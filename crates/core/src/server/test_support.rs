//! Dobles de test del módulo `server`.
use std::collections::{HashSet, VecDeque};
use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use async_trait::async_trait;
use tokio::sync::{mpsc, watch};

use super::health::{HealthProbe, ProbeResult};
use super::logs::{LogLine, Stream};
use super::port::PortChecker;
use super::process::{ProcessSpawner, ServerProcess, SpawnError};
use super::state::ServerState;
use super::supervisor::ServerSink;
use crate::download::Sleeper;

const FAKE_OUTPUT_CAPACITY: usize = 1024;

/// Estado de salida: `None` mientras el proceso sigue vivo; `Some(código)` cuando terminó.
type ExitState = Option<Option<i32>>;

pub struct FakeProcess {
    output: Option<mpsc::Receiver<(Stream, String)>>,
    exit: watch::Receiver<ExitState>,
    exit_on_kill: watch::Sender<ExitState>,
    killed: Arc<AtomicBool>,
    ignore_kill: bool,
}

/// Mando del test sobre un `FakeProcess`: emite salida, fija el código y consulta `kill`.
#[derive(Clone)]
pub struct FakeControl {
    output: mpsc::Sender<(Stream, String)>,
    exit: watch::Sender<ExitState>,
    killed: Arc<AtomicBool>,
}

impl FakeProcess {
    pub fn new() -> (Self, FakeControl) {
        Self::build(false)
    }

    /// Proceso que registra `kill()` pero sigue vivo hasta que el test fije la salida.
    pub fn ignoring_kill() -> (Self, FakeControl) {
        Self::build(true)
    }

    fn build(ignore_kill: bool) -> (Self, FakeControl) {
        let (output_tx, output_rx) = mpsc::channel(FAKE_OUTPUT_CAPACITY);
        let (exit_tx, exit_rx) = watch::channel(None);
        let killed = Arc::new(AtomicBool::new(false));
        let process = Self {
            output: Some(output_rx),
            exit: exit_rx,
            exit_on_kill: exit_tx.clone(),
            killed: Arc::clone(&killed),
            ignore_kill,
        };
        let control = FakeControl {
            output: output_tx,
            exit: exit_tx,
            killed,
        };
        (process, control)
    }
}

impl FakeControl {
    pub fn emit(&self, stream: Stream, line: &str) {
        // Si el receptor ya no existe, el test no observa esa salida.
        let _ = self.output.try_send((stream, line.to_string()));
    }

    pub fn exit(&self, code: Option<i32>) {
        self.exit.send_replace(Some(code));
    }

    pub fn killed(&self) -> bool {
        self.killed.load(Ordering::SeqCst)
    }
}

#[async_trait]
impl ServerProcess for FakeProcess {
    fn take_output(&mut self) -> Option<mpsc::Receiver<(Stream, String)>> {
        self.output.take()
    }

    async fn wait(&mut self) -> Option<i32> {
        match self.exit.wait_for(Option::is_some).await {
            Ok(state) => (*state).flatten(),
            Err(_) => None,
        }
    }

    async fn kill(&mut self) -> io::Result<()> {
        self.killed.store(true, Ordering::SeqCst);
        if !self.ignore_kill {
            self.exit_on_kill.send_replace(Some(None));
        }
        Ok(())
    }
}

type SpawnCall = (PathBuf, Vec<OsString>);

/// Entrega los resultados guionizados en orden y registra cada llamada a `spawn`.
pub struct FakeSpawner {
    results: Mutex<VecDeque<Result<FakeProcess, SpawnError>>>,
    calls: Mutex<Vec<SpawnCall>>,
}

impl FakeSpawner {
    pub fn new(results: Vec<Result<FakeProcess, SpawnError>>) -> Self {
        Self {
            results: Mutex::new(results.into()),
            calls: Mutex::new(Vec::new()),
        }
    }

    pub fn calls(&self) -> Vec<SpawnCall> {
        self.calls
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl ProcessSpawner for FakeSpawner {
    fn spawn(
        &self,
        program: &Path,
        args: &[OsString],
    ) -> Result<Box<dyn ServerProcess>, SpawnError> {
        self.calls
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push((program.to_path_buf(), args.to_vec()));
        let next = self
            .results
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .pop_front()
            .unwrap_or_else(|| Err(SpawnError::NotFound(program.to_path_buf())));
        next.map(|process| Box::new(process) as Box<dyn ServerProcess>)
    }
}

/// Sondeo guionizado: entrega las respuestas en orden, repite la última al agotarse y cuenta las llamadas.
pub struct ScriptedProbe {
    script: Mutex<VecDeque<ProbeResult>>,
    last: Mutex<Option<ProbeResult>>,
    calls: Mutex<Vec<u16>>,
}

impl ScriptedProbe {
    pub fn new(script: Vec<ProbeResult>) -> Self {
        Self {
            script: Mutex::new(script.into()),
            last: Mutex::new(None),
            calls: Mutex::new(Vec::new()),
        }
    }

    /// Puertos consultados, en orden.
    pub fn calls(&self) -> Vec<u16> {
        self.calls
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

#[async_trait]
impl HealthProbe for ScriptedProbe {
    async fn probe(&self, port: u16) -> ProbeResult {
        self.calls
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(port);
        let next = self
            .script
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .pop_front();
        let mut last = self.last.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(result) = next {
            *last = Some(result);
        }
        last.clone().unwrap_or(ProbeResult::Unreachable)
    }
}

/// Puertos ocupados fijados por el test.
pub struct FakePorts {
    busy: HashSet<u16>,
}

impl FakePorts {
    pub fn busy(ports: &[u16]) -> Self {
        Self {
            busy: ports.iter().copied().collect(),
        }
    }
}

impl PortChecker for FakePorts {
    fn is_free(&self, port: u16) -> bool {
        !self.busy.contains(&port)
    }
}

/// Espera que registra la duración pedida y solo cede el control (no hay reloj real).
/// Con compuerta, las esperas de esa duración no terminan hasta que el test la abre.
pub struct YieldingSleeper {
    sleeps: Mutex<Vec<Duration>>,
    gate: Option<(Duration, watch::Receiver<bool>)>,
}

impl YieldingSleeper {
    pub fn new() -> Self {
        Self {
            sleeps: Mutex::new(Vec::new()),
            gate: None,
        }
    }

    /// Las esperas de `duration` quedan bloqueadas hasta enviar `true` por el mando devuelto.
    pub fn gated(duration: Duration) -> (Self, watch::Sender<bool>) {
        let (open, closed) = watch::channel(false);
        let sleeper = Self {
            sleeps: Mutex::new(Vec::new()),
            gate: Some((duration, closed)),
        };
        (sleeper, open)
    }

    pub fn sleeps(&self) -> Vec<Duration> {
        self.sleeps
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

#[async_trait]
impl Sleeper for YieldingSleeper {
    async fn sleep(&self, duration: Duration) {
        self.sleeps
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(duration);
        if let Some((gated, open)) = &self.gate
            && *gated == duration
        {
            let mut open = open.clone();
            // Si el mando se suelta, la espera deja de bloquear.
            let _ = open.wait_for(|is_open| *is_open).await;
        }
        tokio::task::yield_now().await;
    }
}

/// Sumidero que guarda los estados y las líneas de log recibidos.
#[derive(Default)]
pub struct RecordingSink {
    states: Mutex<Vec<ServerState>>,
    logs: Mutex<Vec<LogLine>>,
}

impl RecordingSink {
    pub fn states(&self) -> Vec<ServerState> {
        self.states
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    pub fn logs(&self) -> Vec<LogLine> {
        self.logs
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl ServerSink for RecordingSink {
    fn on_state(&self, state: &ServerState) {
        self.states
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(state.clone());
    }

    fn on_log(&self, line: &LogLine) {
        self.logs
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(line.clone());
    }
}
