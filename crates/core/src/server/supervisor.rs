//! Supervisor del ciclo de vida de llama-server: arranque, sondeo de salud, parada y logs.
//!
//! Una tarea dueña del proceso (`ProcessOwner`) es la única que lo toca: espera su
//! salida o la orden de parada, y mientras tanto drena su salida estándar. El estado
//! compartido nunca se mantiene tomado a través de esperas largas.
use std::future::Future;
use std::io;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::{Mutex, mpsc, oneshot, watch};
use tokio::task::JoinHandle;

use super::args::build_args;
use super::health::{HealthProbe, HealthStatus, ProbeResult};
use super::logs::{DEFAULT_CAPACITY, DEFAULT_MAX_LINE_BYTES, LogBuffer, LogLine, Stream};
use super::port::{PortChecker, suggest_free_port};
use super::process::{ProcessSpawner, ServerProcess, SpawnError};
use super::state::{ErrorKind, ServerEvent, ServerState, transition};
use crate::config::ModelProfile;
use crate::download::Sleeper;

const PROBE_INTERVAL: Duration = Duration::from_millis(500);
const MAX_CONSECUTIVE_UNREACHABLE: u32 = 120;
const STOP_TIMEOUT: Duration = Duration::from_secs(5);
const EXIT_TAIL_LINES: usize = 20;
/// Tope para recoger la salida que llega tras terminar el proceso: un nieto que herede
/// el pipe podría impedir el fin de flujo indefinidamente.
const OUTPUT_DRAIN_TIMEOUT: Duration = Duration::from_secs(2);

type OutputReceiver = mpsc::Receiver<(Stream, String)>;

/// Destino de los cambios de estado y de las líneas de log.
/// Se invoca con el estado tomado, así que no debe bloquear.
pub trait ServerSink: Send + Sync {
    fn on_state(&self, state: &ServerState);
    fn on_log(&self, line: &LogLine);
}

pub struct ServerDeps {
    pub spawner: Arc<dyn ProcessSpawner>,
    pub probe: Arc<dyn HealthProbe>,
    pub ports: Arc<dyn PortChecker>,
    pub sleeper: Arc<dyn Sleeper>,
    pub sink: Arc<dyn ServerSink>,
}

#[derive(Debug, thiserror::Error)]
pub enum StartError {
    #[error("ya hay un servidor en marcha")]
    AlreadyRunning,
    #[error("el puerto {port} está ocupado")]
    PortBusy { port: u16, suggestion: Option<u16> },
    #[error("no se encontró el binario de llama-server")]
    BinaryNotFound,
    #[error("no se pudo lanzar llama-server")]
    SpawnFailed(#[source] io::Error),
}

#[derive(Debug, thiserror::Error)]
pub enum StopError {
    #[error("no hay ningún servidor en marcha")]
    NotRunning,
}

/// Servidor en marcha, para quien necesita su endpoint (el chat).
#[derive(Debug, Clone, PartialEq)]
pub struct RunningServer {
    pub port: u16,
    pub ready: bool,
    pub profile: ModelProfile,
    pub model_file: String,
}

pub struct ServerSupervisor {
    shared: Arc<Shared>,
}

struct Shared {
    deps: ServerDeps,
    inner: Mutex<Inner>,
    /// Serializa las paradas: quien llega durante una parada espera a que termine.
    stop_in_progress: Mutex<()>,
}

struct Inner {
    state: ServerState,
    logs: LogBuffer,
    run: Option<Run>,
    sink: Arc<dyn ServerSink>,
}

/// Lo que el supervisor conserva de la ejecución en curso.
struct Run {
    profile: ModelProfile,
    model_file: String,
    kill_order: Option<oneshot::Sender<()>>,
    finished: watch::Receiver<bool>,
    probe: JoinHandle<()>,
}

impl Inner {
    /// Aplica el evento y avisa al sink si el estado cambia; `false` si no es válido.
    fn apply(&mut self, event: ServerEvent) -> bool {
        let Ok(next) = transition(&self.state, event) else {
            return false;
        };
        if next != self.state {
            self.state = next;
            self.sink.on_state(&self.state);
        }
        true
    }

    fn fail(&mut self, kind: ErrorKind, message: String, suggested_port: Option<u16>) {
        self.apply(ServerEvent::Fail {
            kind,
            message,
            suggested_port,
        });
    }

    fn push_log(&mut self, stream: Stream, text: String) {
        let line = self.logs.push(stream, text);
        self.sink.on_log(&line);
    }

    /// Ordena parar el proceso y devuelve el aviso de que la tarea dueña terminó.
    fn request_kill(&mut self) -> Option<watch::Receiver<bool>> {
        let run = self.run.as_mut()?;
        if let Some(order) = run.kill_order.take() {
            // Si el receptor ya no existe, la tarea dueña terminó y no hay nada que parar.
            let _ = order.send(());
        }
        Some(run.finished.clone())
    }

    fn abort_probe(&self) {
        if let Some(run) = &self.run {
            run.probe.abort();
        }
    }
}

impl Shared {
    async fn apply(&self, event: ServerEvent) {
        self.inner.lock().await.apply(event);
    }

    async fn push_log(&self, stream: Stream, text: String) {
        self.inner.lock().await.push_log(stream, text);
    }

    /// Mata el proceso sin pasar por `StopRequested` (desde `Error` no es válido) y
    /// publica el error solo cuando el proceso ya no existe, para que un nuevo
    /// arranque no se cruce con el proceso viejo.
    async fn fail_and_kill(&self, kind: ErrorKind, message: String) {
        let finished = self.inner.lock().await.request_kill();
        wait_finished(finished).await;
        self.inner.lock().await.fail(kind, message, None);
    }
}

async fn wait_finished(finished: Option<watch::Receiver<bool>>) {
    if let Some(mut finished) = finished {
        // Si la tarea dueña desaparece sin avisar, también ha terminado.
        let _ = finished.wait_for(|done| *done).await;
    }
}

impl ServerSupervisor {
    pub fn new(deps: ServerDeps) -> Self {
        let inner = Inner {
            state: ServerState::Stopped,
            logs: LogBuffer::new(DEFAULT_CAPACITY, DEFAULT_MAX_LINE_BYTES),
            run: None,
            sink: Arc::clone(&deps.sink),
        };
        Self {
            shared: Arc::new(Shared {
                deps,
                inner: Mutex::new(inner),
                stop_in_progress: Mutex::new(()),
            }),
        }
    }

    pub async fn start(
        &self,
        binary: &Path,
        model: &Path,
        profile: ModelProfile,
    ) -> Result<(), StartError> {
        let port = profile.port;
        let mut inner = self.shared.inner.lock().await;
        // `Start` va antes de comprobar el puerto: `Fail` solo es válido desde `Starting`.
        if !inner.apply(ServerEvent::Start { port }) {
            return Err(StartError::AlreadyRunning);
        }
        self.ensure_port_is_free(&mut inner, port)?;
        inner.logs.clear();
        let args = build_args(model, &profile);
        let process = self
            .shared
            .deps
            .spawner
            .spawn(binary, &args)
            .map_err(|error| fail_spawn(&mut inner, error))?;
        inner.run = Some(self.launch(process, profile, model_file_name(model)));
        Ok(())
    }

    fn ensure_port_is_free(&self, inner: &mut Inner, port: u16) -> Result<(), StartError> {
        let ports = &*self.shared.deps.ports;
        if ports.is_free(port) {
            return Ok(());
        }
        let suggestion = suggest_free_port(port, ports);
        inner.fail(
            ErrorKind::PortBusy,
            format!("El puerto {port} está ocupado"),
            suggestion,
        );
        Err(StartError::PortBusy { port, suggestion })
    }

    fn launch(
        &self,
        mut process: Box<dyn ServerProcess>,
        profile: ModelProfile,
        model_file: String,
    ) -> Run {
        let (kill_order, kill_receiver) = oneshot::channel();
        let (finished_sender, finished) = watch::channel(false);
        // Sin salida disponible, un canal cerrado deja el drenaje inerte.
        let output = process.take_output().unwrap_or_else(|| mpsc::channel(1).1);
        let owner = ProcessOwner {
            shared: Arc::clone(&self.shared),
            process,
            output,
        };
        tokio::spawn(owner.run(kill_receiver, finished_sender));
        let probe = tokio::spawn(probe_health(Arc::clone(&self.shared), profile.port));
        Run {
            profile,
            model_file,
            kill_order: Some(kill_order),
            finished,
            probe,
        }
    }

    pub async fn stop(&self) -> Result<(), StopError> {
        let _stopping = self.shared.stop_in_progress.lock().await;
        let finished = {
            let mut inner = self.shared.inner.lock().await;
            if !inner.apply(ServerEvent::StopRequested) {
                return Err(StopError::NotRunning);
            }
            inner.abort_probe();
            inner.request_kill()
        };
        wait_finished(finished).await;
        let mut inner = self.shared.inner.lock().await;
        inner.apply(ServerEvent::StopCompleted);
        inner.run = None;
        Ok(())
    }

    /// Para el servidor si hay uno en marcha (esperando a una parada en curso) y no
    /// hace nada si no lo hay (salida de la app).
    pub async fn shutdown(&self) {
        match self.stop().await {
            Ok(()) | Err(StopError::NotRunning) => {}
        }
    }

    pub async fn state(&self) -> ServerState {
        self.shared.inner.lock().await.state.clone()
    }

    /// Contenido actual del búfer y número de líneas descartadas.
    pub async fn logs(&self) -> (Vec<LogLine>, u64) {
        let inner = self.shared.inner.lock().await;
        (inner.logs.snapshot(), inner.logs.dropped())
    }

    pub async fn running(&self) -> Option<RunningServer> {
        let inner = self.shared.inner.lock().await;
        let (port, ready) = match inner.state {
            ServerState::Starting { port } => (port, false),
            ServerState::Ready { port } => (port, true),
            _ => return None,
        };
        let run = inner.run.as_ref()?;
        Some(RunningServer {
            port,
            ready,
            profile: run.profile.clone(),
            model_file: run.model_file.clone(),
        })
    }
}

fn model_file_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn fail_spawn(inner: &mut Inner, error: SpawnError) -> StartError {
    match error {
        SpawnError::NotFound(_) => {
            let message = "No se encontró el binario de llama-server".to_owned();
            inner.fail(ErrorKind::BinaryNotFound, message, None);
            StartError::BinaryNotFound
        }
        SpawnError::Io(source) => {
            let message = "No se pudo lanzar llama-server".to_owned();
            inner.fail(ErrorKind::SpawnFailed, message, None);
            StartError::SpawnFailed(source)
        }
    }
}

/// Sondea `/health` hasta que el servidor esté listo o falle. Mientras responda
/// "cargando" no hay límite de tiempo; solo cuentan los sondeos inalcanzables seguidos.
async fn probe_health(shared: Arc<Shared>, port: u16) {
    let mut unreachable_streak = 0;
    loop {
        match shared.deps.probe.probe(port).await {
            ProbeResult::Status(HealthStatus::Ready) => {
                shared.apply(ServerEvent::HealthReady).await;
                return;
            }
            ProbeResult::Status(HealthStatus::Loading) => {
                unreachable_streak = 0;
                shared.apply(ServerEvent::HealthLoading).await;
            }
            ProbeResult::Status(HealthStatus::Failed(message)) => {
                shared.fail_and_kill(ErrorKind::HealthFailed, message).await;
                return;
            }
            ProbeResult::Unreachable => {
                unreachable_streak += 1;
                if unreachable_streak >= MAX_CONSECUTIVE_UNREACHABLE {
                    let message = format!("llama-server no responde en el puerto {port}");
                    shared.fail_and_kill(ErrorKind::Unreachable, message).await;
                    return;
                }
            }
        }
        shared.deps.sleeper.sleep(PROBE_INTERVAL).await;
    }
}

/// Única tarea que posee el proceso: así `wait` y `kill` nunca compiten por el `&mut`.
struct ProcessOwner {
    shared: Arc<Shared>,
    process: Box<dyn ServerProcess>,
    // Vive tanto como el proceso: soltarlo antes enviaría SIGPIPE al hijo en macOS.
    output: OutputReceiver,
}

impl ProcessOwner {
    async fn run(mut self, kill_order: oneshot::Receiver<()>, finished: watch::Sender<bool>) {
        let exit = tokio::select! {
            biased;
            code = pump_until(&self.shared, &mut self.output, self.process.wait()) => Some(code),
            // Solo `stop` y los fallos de salud envían la orden. Si el supervisor se soltara
            // sin pararlo, quedarían `kill_on_drop` y el Job Object; la app llama a `shutdown`.
            _ = kill_order => None,
        };
        match exit {
            Some(code) => {
                self.drain_late_output().await;
                self.report_exit(code).await;
            }
            None => self.terminate().await,
        }
        finished.send_replace(true);
    }

    /// Tras `wait` los lectores de salida pueden ir por detrás: se recoge hasta el fin
    /// de flujo, con tope, para que el resumen del error incluya las últimas líneas.
    async fn drain_late_output(&mut self) {
        let shared = &*self.shared;
        let output = &mut self.output;
        let until_eof = async {
            while let Some((stream, text)) = output.recv().await {
                shared.push_log(stream, text).await;
            }
        };
        tokio::select! {
            biased;
            () = until_eof => {}
            () = shared.deps.sleeper.sleep(OUTPUT_DRAIN_TIMEOUT) => {}
        }
    }

    async fn report_exit(&mut self, code: Option<i32>) {
        let mut inner = self.shared.inner.lock().await;
        let tail = inner
            .logs
            .tail(EXIT_TAIL_LINES)
            .into_iter()
            .map(|line| line.text)
            .collect();
        inner.apply(ServerEvent::ProcessExited { code, tail });
        inner.abort_probe();
    }

    /// Mata el proceso y espera su salida con tope; si no la confirma, lo suelta
    /// (`kill_on_drop`) y lo anota en el log.
    async fn terminate(&mut self) {
        // Si el proceso ya había terminado, `wait` lo confirma igualmente.
        let _ = self.process.kill().await;
        let exited = exited_within_timeout(&mut *self.process, &*self.shared.deps.sleeper);
        let confirmed = pump_until(&self.shared, &mut self.output, exited).await;
        if !confirmed {
            let note = "[app-llama] llama-server no confirmó la salida en 5 s".to_owned();
            self.shared.push_log(Stream::Stderr, note).await;
        }
    }
}

async fn exited_within_timeout(process: &mut dyn ServerProcess, sleeper: &dyn Sleeper) -> bool {
    tokio::select! {
        biased;
        _ = process.wait() => true,
        () = sleeper.sleep(STOP_TIMEOUT) => false,
    }
}

/// Espera a `until` sin dejar de pasar la salida del proceso al log: si no se drena,
/// el pipe se llena y el servidor se bloquea escribiendo.
async fn pump_until<F: Future>(
    shared: &Shared,
    output: &mut OutputReceiver,
    until: F,
) -> F::Output {
    tokio::pin!(until);
    loop {
        tokio::select! {
            biased;
            Some((stream, text)) = output.recv() => shared.push_log(stream, text).await,
            result = &mut until => return result,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io;
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use std::time::Duration;

    use super::*;
    use crate::config::{ModelHints, ModelProfile, default_profile};
    use crate::server::args::build_args;
    use crate::server::health::{HealthStatus, ProbeResult};
    use crate::server::logs::Stream;
    use crate::server::process::SpawnError;
    use crate::server::state::{ErrorKind, ServerState};
    use crate::server::test_support::{
        FakeControl, FakePorts, FakeProcess, FakeSpawner, RecordingSink, ScriptedProbe,
        YieldingSleeper,
    };

    const STOP_WAIT: Duration = Duration::from_secs(5);

    struct Harness {
        supervisor: Arc<ServerSupervisor>,
        sink: Arc<RecordingSink>,
        probe: Arc<ScriptedProbe>,
        spawner: Arc<FakeSpawner>,
        sleeper: Arc<YieldingSleeper>,
    }

    fn harness_with(
        spawns: Vec<Result<FakeProcess, SpawnError>>,
        script: Vec<ProbeResult>,
        busy_ports: &[u16],
        sleeper: Arc<YieldingSleeper>,
    ) -> Harness {
        let sink = Arc::new(RecordingSink::default());
        let probe = Arc::new(ScriptedProbe::new(script));
        let spawner = Arc::new(FakeSpawner::new(spawns));
        let supervisor = Arc::new(ServerSupervisor::new(ServerDeps {
            spawner: spawner.clone(),
            probe: probe.clone(),
            ports: Arc::new(FakePorts::busy(busy_ports)),
            sleeper: sleeper.clone(),
            sink: sink.clone(),
        }));
        Harness {
            supervisor,
            sink,
            probe,
            spawner,
            sleeper,
        }
    }

    fn harness(spawns: Vec<Result<FakeProcess, SpawnError>>, script: Vec<ProbeResult>) -> Harness {
        harness_with(spawns, script, &[], Arc::new(YieldingSleeper::new()))
    }

    fn one_process() -> (Result<FakeProcess, SpawnError>, FakeControl) {
        let (process, control) = FakeProcess::new();
        (Ok(process), control)
    }

    fn profile() -> ModelProfile {
        default_profile(&ModelHints {
            context_length: Some(32768),
            block_count: Some(32),
            has_chat_template: true,
        })
    }

    fn binary() -> PathBuf {
        PathBuf::from("llama-server")
    }

    fn model() -> PathBuf {
        PathBuf::from("modelo.gguf")
    }

    async fn start(h: &Harness) -> Result<(), StartError> {
        h.supervisor.start(&binary(), &model(), profile()).await
    }

    fn loading() -> ProbeResult {
        ProbeResult::Status(HealthStatus::Loading)
    }

    fn ready() -> ProbeResult {
        ProbeResult::Status(HealthStatus::Ready)
    }

    fn failed(message: &str) -> ProbeResult {
        ProbeResult::Status(HealthStatus::Failed(message.to_owned()))
    }

    fn repeated(result: ProbeResult, times: usize) -> Vec<ProbeResult> {
        vec![result; times]
    }

    fn starting() -> ServerState {
        ServerState::Starting { port: 8080 }
    }

    fn ready_state() -> ServerState {
        ServerState::Ready { port: 8080 }
    }

    fn error(kind: ErrorKind, message: &str, suggested_port: Option<u16>) -> ServerState {
        ServerState::Error {
            kind,
            message: message.to_owned(),
            suggested_port,
        }
    }

    /// Cede el control hasta que se cumpla la condición; falla en vez de colgarse.
    async fn until(mut condition: impl FnMut() -> bool) {
        for _ in 0..100_000 {
            if condition() {
                return;
            }
            tokio::task::yield_now().await;
        }
        panic!("la condición no se cumplió");
    }

    async fn settle() {
        for _ in 0..500 {
            tokio::task::yield_now().await;
        }
    }

    async fn until_state(h: &Harness, expected: ServerState) {
        until(|| h.sink.states().last() == Some(&expected)).await;
    }

    #[tokio::test]
    async fn arranque_cargando_y_listo() {
        let (process, _control) = one_process();
        let h = harness(vec![process], vec![loading(), loading(), ready()]);

        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        assert_eq!(h.sink.states(), vec![starting(), ready_state()]);
        assert_eq!(h.supervisor.state().await, ready_state());
    }

    #[tokio::test]
    async fn arranque_pasa_args_de_build_args() {
        let (process, _control) = one_process();
        let h = harness(vec![process], vec![ready()]);

        start(&h).await.unwrap();

        assert_eq!(
            h.spawner.calls(),
            vec![(binary(), build_args(Path::new("modelo.gguf"), &profile()))]
        );
    }

    #[tokio::test]
    async fn sondeo_cada_500_ms() {
        let (process, _control) = one_process();
        let script = vec![loading(), loading(), loading(), ready()];
        let h = harness(vec![process], script);

        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        assert_eq!(h.sleeper.sleeps(), vec![Duration::from_millis(500); 3]);
        assert_eq!(h.probe.calls(), vec![8080; 4]);
    }

    #[tokio::test]
    async fn arranque_tolera_unreachable_inicial() {
        let (process, _control) = one_process();
        let mut script = repeated(ProbeResult::Unreachable, 5);
        script.push(ready());
        let h = harness(vec![process], script);

        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        assert_eq!(h.sink.states(), vec![starting(), ready_state()]);
    }

    #[tokio::test]
    async fn arranque_unreachable_persistente() {
        let (process, control) = one_process();
        let h = harness(vec![process], repeated(ProbeResult::Unreachable, 120));

        start(&h).await.unwrap();
        until(|| h.sink.states().len() == 2).await;
        settle().await;

        assert_eq!(
            h.sink.states(),
            vec![
                starting(),
                error(
                    ErrorKind::Unreachable,
                    "llama-server no responde en el puerto 8080",
                    None
                )
            ]
        );
        assert_eq!(h.probe.calls().len(), 120);
        assert!(control.killed());
    }

    #[tokio::test]
    async fn unreachable_se_reinicia_con_respuesta() {
        let (process, _control) = one_process();
        let mut script = repeated(ProbeResult::Unreachable, 119);
        script.push(loading());
        script.extend(repeated(ProbeResult::Unreachable, 119));
        script.push(ready());
        let h = harness(vec![process], script);

        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        assert_eq!(h.sink.states(), vec![starting(), ready_state()]);
        assert_eq!(h.probe.calls().len(), 240);
    }

    #[tokio::test]
    async fn carga_larga_no_caduca() {
        let (process, _control) = one_process();
        let mut script = repeated(loading(), 1000);
        script.push(ready());
        let h = harness(vec![process], script);

        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        assert_eq!(h.sink.states(), vec![starting(), ready_state()]);
    }

    #[tokio::test]
    async fn health_failed_da_error() {
        let (process, control) = one_process();
        let h = harness(vec![process], vec![failed("boom")]);

        start(&h).await.unwrap();
        until(|| h.sink.states().len() == 2).await;
        settle().await;

        assert_eq!(
            h.sink.states(),
            vec![starting(), error(ErrorKind::HealthFailed, "boom", None)]
        );
        assert!(control.killed());
    }

    #[tokio::test]
    async fn puerto_ocupado_no_lanza() {
        let h = harness_with(vec![], vec![], &[8080], Arc::new(YieldingSleeper::new()));

        let result = start(&h).await;

        assert!(matches!(
            result,
            Err(StartError::PortBusy {
                port: 8080,
                suggestion: Some(8081)
            })
        ));
        let busy = error(
            ErrorKind::PortBusy,
            "El puerto 8080 está ocupado",
            Some(8081),
        );
        assert_eq!(h.sink.states(), vec![starting(), busy]);
        assert!(h.spawner.calls().is_empty());
    }

    #[tokio::test]
    async fn puerto_ocupado_se_puede_reintentar_desde_error() {
        let h = harness_with(vec![], vec![], &[8080], Arc::new(YieldingSleeper::new()));
        let busy = error(
            ErrorKind::PortBusy,
            "El puerto 8080 está ocupado",
            Some(8081),
        );

        let first = start(&h).await;
        let second = start(&h).await;

        assert!(matches!(
            first,
            Err(StartError::PortBusy { port: 8080, .. })
        ));
        assert!(matches!(
            second,
            Err(StartError::PortBusy { port: 8080, .. })
        ));
        assert_eq!(
            h.sink.states(),
            vec![starting(), busy.clone(), starting(), busy]
        );
        assert!(h.spawner.calls().is_empty());
    }

    #[tokio::test]
    async fn binario_inexistente() {
        let spawn = Err(SpawnError::NotFound(binary()));
        let h = harness(vec![spawn], vec![]);

        let result = start(&h).await;

        assert!(matches!(result, Err(StartError::BinaryNotFound)));
        let expected = error(
            ErrorKind::BinaryNotFound,
            "No se encontró el binario de llama-server",
            None,
        );
        assert_eq!(h.sink.states(), vec![starting(), expected]);
    }

    #[tokio::test]
    async fn fallo_de_spawn() {
        let spawn = Err(SpawnError::Io(io::Error::other("sin permisos")));
        let h = harness(vec![spawn], vec![]);

        let result = start(&h).await;

        assert!(matches!(result, Err(StartError::SpawnFailed(_))));
        let expected = error(
            ErrorKind::SpawnFailed,
            "No se pudo lanzar llama-server",
            None,
        );
        assert_eq!(h.sink.states(), vec![starting(), expected]);
    }

    #[tokio::test]
    async fn proceso_termina_durante_carga() {
        let (process, control) = one_process();
        let h = harness(vec![process], repeated(loading(), 1));

        start(&h).await.unwrap();
        for n in 1..=30 {
            control.emit(Stream::Stdout, &format!("linea {n}"));
        }
        control.exit(Some(1));
        until(|| h.sink.states().len() == 2).await;

        let states = h.sink.states();
        let ServerState::Error {
            kind,
            message,
            suggested_port,
        } = &states[1]
        else {
            panic!("se esperaba Error, llegó {:?}", states[1]);
        };
        assert_eq!(*kind, ErrorKind::Exited);
        assert_eq!(*suggested_port, None);
        let mut expected = vec!["llama-server terminó con el código 1".to_owned()];
        expected.extend((11..=30).map(|n| format!("linea {n}")));
        let lines: Vec<String> = message.lines().map(str::to_owned).collect();
        assert_eq!(lines, expected);
    }

    #[tokio::test]
    async fn proceso_termina_estando_listo() {
        let (process, control) = one_process();
        let h = harness(vec![process], vec![ready()]);

        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;
        control.exit(Some(139));
        until(|| h.sink.states().len() == 3).await;

        assert_eq!(
            h.sink.states()[2],
            error(
                ErrorKind::Exited,
                "llama-server terminó con el código 139",
                None
            )
        );
    }

    #[tokio::test]
    async fn segundo_arranque_rechazado() {
        let (process, _control) = one_process();
        let h = harness(vec![process], vec![ready()]);
        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        let second = start(&h).await;

        assert!(matches!(second, Err(StartError::AlreadyRunning)));
        assert_eq!(h.spawner.calls().len(), 1);
        assert_eq!(h.sink.states(), vec![starting(), ready_state()]);
    }

    #[tokio::test]
    async fn parar_desde_listo() {
        let (process, control) = one_process();
        let h = harness(vec![process], vec![ready()]);
        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        h.supervisor.stop().await.unwrap();

        assert!(control.killed());
        assert_eq!(
            h.sink.states(),
            vec![
                starting(),
                ready_state(),
                ServerState::Stopping,
                ServerState::Stopped
            ]
        );
    }

    #[tokio::test]
    async fn parar_durante_carga() {
        let (process, _control) = one_process();
        let h = harness(vec![process], vec![loading()]);
        start(&h).await.unwrap();
        until(|| !h.probe.calls().is_empty()).await;

        h.supervisor.stop().await.unwrap();
        let calls_at_stop = h.probe.calls().len();
        settle().await;

        assert_eq!(h.supervisor.state().await, ServerState::Stopped);
        assert_eq!(h.probe.calls().len(), calls_at_stop);
    }

    #[tokio::test]
    async fn parar_proceso_que_no_confirma_salida() {
        let (process, control) = FakeProcess::ignoring_kill();
        let h = harness(vec![Ok(process)], vec![ready()]);
        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        let result = h.supervisor.stop().await;

        assert!(result.is_ok());
        assert!(control.killed());
        assert_eq!(h.supervisor.state().await, ServerState::Stopped);
        assert!(h.sleeper.sleeps().contains(&STOP_WAIT));
        let (lines, _) = h.supervisor.logs().await;
        assert!(
            lines
                .iter()
                .any(|l| l.text.contains("no confirmó la salida"))
        );
    }

    #[tokio::test]
    async fn parar_sin_servidor() {
        let h = harness(vec![], vec![]);

        let result = h.supervisor.stop().await;

        assert!(matches!(result, Err(StopError::NotRunning)));
        assert!(h.sink.states().is_empty());
    }

    #[tokio::test]
    async fn shutdown_sin_servidor_es_noop() {
        let h = harness(vec![], vec![]);

        h.supervisor.shutdown().await;

        assert!(h.sink.states().is_empty());
    }

    #[tokio::test]
    async fn shutdown_con_servidor_para() {
        let (process, control) = one_process();
        let h = harness(vec![process], vec![ready()]);
        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        h.supervisor.shutdown().await;

        assert!(control.killed());
        assert_eq!(h.supervisor.state().await, ServerState::Stopped);
    }

    #[tokio::test]
    async fn logs_llegan_al_sink_y_al_buffer() {
        let (process, control) = one_process();
        let h = harness(vec![process], vec![loading()]);
        start(&h).await.unwrap();

        control.emit(Stream::Stdout, "uno");
        control.emit(Stream::Stderr, "dos");
        control.emit(Stream::Stdout, "tres");
        until(|| h.sink.logs().len() == 3).await;

        let (lines, dropped) = h.supervisor.logs().await;
        assert_eq!(lines, h.sink.logs());
        assert_eq!(dropped, 0);
        let texts: Vec<_> = lines
            .iter()
            .map(|l| (l.seq, l.stream, l.text.as_str()))
            .collect();
        assert_eq!(
            texts,
            vec![
                (0, Stream::Stdout, "uno"),
                (1, Stream::Stderr, "dos"),
                (2, Stream::Stdout, "tres")
            ]
        );
    }

    #[tokio::test]
    async fn reinicio_tras_error() {
        let (first, first_control) = one_process();
        let (second, _second_control) = one_process();
        let h = harness(vec![first, second], vec![loading()]);
        start(&h).await.unwrap();
        first_control.exit(Some(1));
        until(|| h.sink.states().len() == 2).await;

        start(&h).await.unwrap();

        assert_eq!(h.spawner.calls().len(), 2);
        assert_eq!(h.supervisor.state().await, starting());
    }

    #[tokio::test]
    async fn reinicio_limpia_logs() {
        let (first, first_control) = one_process();
        let (second, second_control) = one_process();
        let h = harness(vec![first, second], vec![loading()]);
        start(&h).await.unwrap();
        first_control.emit(Stream::Stdout, "viejo 1");
        first_control.emit(Stream::Stdout, "viejo 2");
        until(|| h.sink.logs().len() == 2).await;
        first_control.exit(Some(1));
        until(|| h.sink.states().len() == 2).await;

        start(&h).await.unwrap();
        second_control.emit(Stream::Stdout, "nuevo");
        until(|| h.sink.logs().len() == 3).await;

        let (lines, dropped) = h.supervisor.logs().await;
        let texts: Vec<_> = lines.iter().map(|l| (l.seq, l.text.as_str())).collect();
        assert_eq!(texts, vec![(2, "nuevo")]);
        assert_eq!(dropped, 0);
    }

    #[tokio::test]
    async fn running_expone_puerto_y_perfil() {
        let (process, _control) = one_process();
        let mut script = repeated(loading(), 50);
        script.push(ready());
        let h = harness(vec![process], script);
        let tuned = ModelProfile {
            temperature: 0.3,
            ..profile()
        };

        h.supervisor
            .start(&binary(), &model(), tuned.clone())
            .await
            .unwrap();
        let loading_view = h.supervisor.running().await;
        until_state(&h, ready_state()).await;
        let ready_view = h.supervisor.running().await;
        h.supervisor.stop().await.unwrap();

        assert!(!loading_view.unwrap().ready);
        let ready_view = ready_view.unwrap();
        assert!(ready_view.ready);
        assert_eq!(ready_view.port, 8080);
        assert_eq!(ready_view.profile, tuned);
        assert!(h.supervisor.running().await.is_none());
    }

    #[test]
    fn nombre_de_fichero_del_modelo() {
        assert_eq!(
            model_file_name(&Path::new("modelos").join("qwen.gguf")),
            "qwen.gguf"
        );
        assert_eq!(model_file_name(Path::new("")), "");
    }

    #[tokio::test]
    async fn running_expone_el_fichero_del_modelo() {
        let (process, _control) = one_process();
        let h = harness(vec![process], vec![ready()]);

        h.supervisor
            .start(
                &binary(),
                &Path::new("modelos").join("qwen.gguf"),
                profile(),
            )
            .await
            .unwrap();
        until_state(&h, ready_state()).await;
        let view = h.supervisor.running().await;
        h.supervisor.stop().await.unwrap();

        assert_eq!(view.unwrap().model_file, "qwen.gguf");
    }

    #[tokio::test]
    async fn arranque_no_se_acepta_mientras_el_kill_esta_pendiente() {
        let (process, old_control) = FakeProcess::ignoring_kill();
        let (second, _second_control) = one_process();
        let (sleeper, gate) = YieldingSleeper::gated(STOP_WAIT);
        let sleeper = Arc::new(sleeper);
        let h = harness_with(
            vec![Ok(process), second],
            vec![failed("boom"), loading()],
            &[],
            sleeper,
        );
        start(&h).await.unwrap();
        until(|| h.sleeper.sleeps().contains(&STOP_WAIT)).await;
        settle().await;

        let during_kill = start(&h).await;
        assert!(matches!(during_kill, Err(StartError::AlreadyRunning)));
        assert_eq!(h.sink.states(), vec![starting()]);

        gate.send_replace(true);
        until(|| h.sink.states().len() == 2).await;
        old_control.exit(Some(1));
        settle().await;
        assert_eq!(
            h.sink.states(),
            vec![starting(), error(ErrorKind::HealthFailed, "boom", None)]
        );

        start(&h).await.unwrap();
        old_control.exit(Some(2));
        settle().await;
        assert_eq!(h.supervisor.state().await, starting());
        assert_eq!(h.spawner.calls().len(), 2);
    }

    #[tokio::test]
    async fn los_logs_se_drenan_mientras_se_espera_la_parada() {
        let (process, control) = FakeProcess::ignoring_kill();
        let (sleeper, gate) = YieldingSleeper::gated(STOP_WAIT);
        let h = harness_with(vec![Ok(process)], vec![ready()], &[], Arc::new(sleeper));
        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;

        let stopping = tokio::spawn({
            let supervisor = Arc::clone(&h.supervisor);
            async move { supervisor.stop().await }
        });
        until(|| h.sleeper.sleeps().contains(&STOP_WAIT)).await;
        control.emit(Stream::Stdout, "durante la parada");
        until(|| h.sink.logs().iter().any(|l| l.text == "durante la parada")).await;
        let (lines, _) = h.supervisor.logs().await;
        assert!(lines.iter().any(|l| l.text == "durante la parada"));

        gate.send_replace(true);
        assert!(stopping.await.unwrap().is_ok());
        assert_eq!(h.supervisor.state().await, ServerState::Stopped);
    }

    #[tokio::test]
    async fn salida_tardia_tras_terminar_entra_en_el_error_y_en_los_logs() {
        let (process, control) = one_process();
        let (sleeper, _gate) = YieldingSleeper::gated(OUTPUT_DRAIN_TIMEOUT);
        let h = harness_with(vec![process], vec![loading()], &[], Arc::new(sleeper));
        start(&h).await.unwrap();
        for n in 1..=10 {
            control.emit(Stream::Stdout, &format!("temprana {n}"));
        }
        control.exit(Some(1));
        tokio::spawn(async move {
            tokio::task::yield_now().await;
            for n in 1..=15 {
                control.emit(Stream::Stderr, &format!("tardia {n}"));
            }
        });
        until(|| h.sink.states().len() == 2).await;

        let ServerState::Error { message, .. } = &h.sink.states()[1] else {
            panic!("se esperaba Error");
        };
        let mut expected = vec!["llama-server terminó con el código 1".to_owned()];
        expected.extend((6..=10).map(|n| format!("temprana {n}")));
        expected.extend((1..=15).map(|n| format!("tardia {n}")));
        let lines: Vec<String> = message.lines().map(str::to_owned).collect();
        assert_eq!(lines, expected);
        let (logs, _) = h.supervisor.logs().await;
        assert_eq!(logs.len(), 25);
        assert_eq!(h.sink.logs(), logs);
    }

    #[tokio::test]
    async fn drenaje_tras_terminar_esta_acotado_si_no_hay_eof() {
        let (process, control) = one_process();
        let (sleeper, gate) = YieldingSleeper::gated(OUTPUT_DRAIN_TIMEOUT);
        let h = harness_with(vec![process], vec![loading()], &[], Arc::new(sleeper));
        start(&h).await.unwrap();
        control.emit(Stream::Stdout, "ultima");
        control.exit(Some(1));
        until(|| h.sleeper.sleeps().contains(&OUTPUT_DRAIN_TIMEOUT)).await;
        settle().await;
        assert_eq!(h.sink.states(), vec![starting()]);

        gate.send_replace(true);
        until(|| h.sink.states().len() == 2).await;

        let ServerState::Error { message, .. } = &h.sink.states()[1] else {
            panic!("se esperaba Error");
        };
        assert!(message.ends_with("ultima"));
        drop(control);
    }

    #[tokio::test]
    async fn shutdown_espera_a_la_parada_en_curso() {
        let (process, control) = FakeProcess::ignoring_kill();
        let (sleeper, gate) = YieldingSleeper::gated(STOP_WAIT);
        let h = harness_with(vec![Ok(process)], vec![ready()], &[], Arc::new(sleeper));
        start(&h).await.unwrap();
        until_state(&h, ready_state()).await;
        let stopping = tokio::spawn({
            let supervisor = Arc::clone(&h.supervisor);
            async move { supervisor.stop().await }
        });
        until(|| h.sleeper.sleeps().contains(&STOP_WAIT)).await;

        let shutting_down = tokio::spawn({
            let supervisor = Arc::clone(&h.supervisor);
            async move { supervisor.shutdown().await }
        });
        settle().await;
        assert!(!shutting_down.is_finished());

        gate.send_replace(true);
        shutting_down.await.unwrap();
        assert_eq!(h.supervisor.state().await, ServerState::Stopped);
        assert!(stopping.await.unwrap().is_ok());
        drop(control);
    }
}
