//! Comandos y eventos Tauri del servidor llama-server.
use std::io;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use app_llama_core::download::TokioSleeper;
use app_llama_core::library::{LibraryEntry, LibraryError, ModelStatus};
use app_llama_core::runtime::RuntimeManager;
use app_llama_core::server::{
    HttpHealthProbe, LogLine, RunningServer, ServerDeps, ServerSink, ServerState, ServerSupervisor,
    StartError, StopError, TcpPortChecker, TokioSpawner, endpoint_url,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime, State};

use super::error::ErrorPayload;
use super::profiles::ProfilesAppState;

const STATUS_EVENT: &str = "server://status";
const LOG_EVENT: &str = "server://log";
/// Tope de la parada al salir de la app, por si el servidor no responde.
const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(5);

/// Cualquier fallo de un comando del servidor, con sus códigos para la UI.
#[derive(Debug)]
enum ServerCommandError {
    Start(StartError),
    Stop(StopError),
    Library(LibraryError),
    /// No se pudo leer el estado del runtime; el detalle puede llevar rutas.
    RuntimeUnreadable,
    NoRuntime,
    ModelNotReady,
}

impl From<StartError> for ServerCommandError {
    fn from(error: StartError) -> Self {
        Self::Start(error)
    }
}

impl From<StopError> for ServerCommandError {
    fn from(error: StopError) -> Self {
        Self::Stop(error)
    }
}

impl From<LibraryError> for ServerCommandError {
    fn from(error: LibraryError) -> Self {
        Self::Library(error)
    }
}

fn payload(code: &'static str, message: &str) -> ErrorPayload {
    ErrorPayload {
        code,
        message: message.to_owned(),
    }
}

/// Nunca incluye el detalle de los errores de E/S: podría arrastrar rutas del usuario.
impl From<ServerCommandError> for ErrorPayload {
    fn from(error: ServerCommandError) -> Self {
        match error {
            ServerCommandError::Start(StartError::AlreadyRunning) => {
                payload("AlreadyRunning", "Ya hay un servidor en marcha")
            }
            ServerCommandError::Start(StartError::PortBusy { port, .. }) => {
                payload("PortBusy", &format!("El puerto {port} está ocupado"))
            }
            ServerCommandError::Start(StartError::BinaryNotFound) => payload(
                "BinaryNotFound",
                "No se encontró el binario de llama-server",
            ),
            ServerCommandError::Start(StartError::SpawnFailed(_)) => {
                payload("SpawnFailed", "No se pudo lanzar llama-server")
            }
            ServerCommandError::Stop(StopError::NotRunning) => {
                payload("NotRunning", "No hay ningún servidor en marcha")
            }
            ServerCommandError::Library(error) => error.into(),
            ServerCommandError::RuntimeUnreadable => payload("Io", "Error de acceso al disco"),
            ServerCommandError::NoRuntime => {
                payload("NoRuntime", "No hay un runtime de llama.cpp instalado")
            }
            ServerCommandError::ModelNotReady => {
                payload("ModelNotReady", "El modelo no está listo para ejecutarse")
            }
        }
    }
}

/// Líneas del búfer de logs y cuántas se descartaron por falta de espacio.
#[derive(Debug, Serialize)]
pub struct LogsDto {
    lines: Vec<LogLine>,
    dropped: u64,
}

/// Lo que la UI necesita saber del servidor en marcha.
#[derive(Debug, Serialize)]
pub struct RunningServerDto {
    model_file: String,
    ready: bool,
    ctx_size: u32,
    #[serde(serialize_with = "serialize_shortest_f32")]
    temperature: f32,
}

/// Serializa el `f32` con su decimal más corto (`0.8`), no ensanchado a `f64`
/// (`0.800000011920929`), para que la UI reciba lo que el usuario escribió.
fn serialize_shortest_f32<S: serde::Serializer>(
    value: &f32,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    let shortest: f64 = value
        .to_string()
        .parse()
        .map_err(serde::ser::Error::custom)?;
    serializer.serialize_f64(shortest)
}

impl From<RunningServer> for RunningServerDto {
    fn from(running: RunningServer) -> Self {
        Self {
            model_file: running.model_file,
            ready: running.ready,
            ctx_size: running.profile.ctx_size,
            temperature: running.profile.temperature,
        }
    }
}

/// Solo se ejecutan modelos completos y válidos, con su primer fragmento.
fn launchable_model(entry: &LibraryEntry) -> Result<&Path, ServerCommandError> {
    match (&entry.status, entry.files.first()) {
        (ModelStatus::Ready, Some(first)) => Ok(first),
        _ => Err(ServerCommandError::ModelNotReady),
    }
}

fn endpoint_of(state: &ServerState) -> Option<String> {
    match state {
        ServerState::Ready { port } => Some(endpoint_url(*port)),
        _ => None,
    }
}

/// Emite los cambios del supervisor a la UI. Emitir es informativo y no bloquea.
pub struct TauriServerSink<R: Runtime> {
    app: AppHandle<R>,
}

impl<R: Runtime> TauriServerSink<R> {
    pub fn new(app: AppHandle<R>) -> Self {
        Self { app }
    }
}

impl<R: Runtime> ServerSink for TauriServerSink<R> {
    fn on_state(&self, state: &ServerState) {
        let _ = self.app.emit(STATUS_EVENT, state);
    }

    fn on_log(&self, line: &LogLine) {
        let _ = self.app.emit(LOG_EVENT, line);
    }
}

pub struct ServerAppState {
    supervisor: Arc<ServerSupervisor>,
    runtime: Arc<RuntimeManager>,
    profiles: ProfilesAppState,
}

impl ServerAppState {
    pub async fn running(&self) -> Option<RunningServer> {
        self.supervisor.running().await
    }

    /// Para el servidor al salir de la app, esperando como mucho `SHUTDOWN_TIMEOUT`.
    /// Debe llamarse fuera de una tarea async (el bucle de eventos de la app).
    pub fn shutdown_blocking(&self) {
        let supervisor = Arc::clone(&self.supervisor);
        tauri::async_runtime::block_on(async move {
            // `stop()` ya envía `kill()` antes de esperar; si se agota el plazo se abandona la
            // espera y, en Windows, el Job Object mata al hijo al cerrarse el proceso de la app.
            let _ = tokio::time::timeout(SHUTDOWN_TIMEOUT, supervisor.shutdown()).await;
        });
    }
}

#[cfg(windows)]
fn production_spawner() -> TokioSpawner {
    TokioSpawner::with_kill_on_close_job().unwrap_or_else(|error| {
        eprintln!("no se pudo crear el Job Object de llama-server: {error}");
        TokioSpawner::default()
    })
}

#[cfg(not(windows))]
fn production_spawner() -> TokioSpawner {
    TokioSpawner::default()
}

/// Estado con las implementaciones reales. Debe crearse después del runtime y de los perfiles.
pub fn production_state<R: Runtime>(
    runtime: Arc<RuntimeManager>,
    profiles: ProfilesAppState,
    app: AppHandle<R>,
) -> Result<ServerAppState, reqwest::Error> {
    let deps = ServerDeps {
        spawner: Arc::new(production_spawner()),
        probe: Arc::new(HttpHealthProbe::new()?),
        ports: Arc::new(TcpPortChecker),
        sleeper: Arc::new(TokioSleeper),
        sink: Arc::new(TauriServerSink::new(app)),
    };
    Ok(ServerAppState {
        supervisor: Arc::new(ServerSupervisor::new(deps)),
        runtime,
        profiles,
    })
}

async fn start_server(state: &ServerAppState, model_id: String) -> Result<(), ServerCommandError> {
    let binary = state
        .runtime
        .active_server_path()
        .await
        .map_err(|_| ServerCommandError::RuntimeUnreadable)?
        .ok_or(ServerCommandError::NoRuntime)?;
    let profiles = state.profiles.clone();
    let (entry, profile) =
        tauri::async_runtime::spawn_blocking(move || profiles.entry_and_profile(&model_id))
            .await
            .map_err(|error| LibraryError::Io(io::Error::other(error)))??;
    let model = launchable_model(&entry)?;
    state.supervisor.start(&binary, model, profile).await?;
    Ok(())
}

#[tauri::command]
pub async fn server_start(
    state: State<'_, ServerAppState>,
    model_id: String,
) -> Result<(), ErrorPayload> {
    Ok(start_server(&state, model_id).await?)
}

#[tauri::command]
pub async fn server_stop(state: State<'_, ServerAppState>) -> Result<(), ErrorPayload> {
    state
        .supervisor
        .stop()
        .await
        .map_err(|error| ServerCommandError::from(error).into())
}

#[tauri::command]
pub async fn server_status(state: State<'_, ServerAppState>) -> Result<ServerState, ErrorPayload> {
    Ok(state.supervisor.state().await)
}

#[tauri::command]
pub async fn server_logs(state: State<'_, ServerAppState>) -> Result<LogsDto, ErrorPayload> {
    let (lines, dropped) = state.supervisor.logs().await;
    Ok(LogsDto { lines, dropped })
}

#[tauri::command]
pub async fn server_endpoint(
    state: State<'_, ServerAppState>,
) -> Result<Option<String>, ErrorPayload> {
    Ok(endpoint_of(&state.supervisor.state().await))
}

#[tauri::command]
pub async fn server_running(
    state: State<'_, ServerAppState>,
) -> Result<Option<RunningServerDto>, ErrorPayload> {
    Ok(state.running().await.map(RunningServerDto::from))
}

#[cfg(test)]
mod tests {
    use super::*;
    use app_llama_core::config::ModelProfile;
    use app_llama_core::library::Origin;
    use app_llama_core::server::{ErrorKind, Stream};
    use serde_json::json;
    use std::path::PathBuf;
    use std::sync::Mutex;
    use tauri::Listener;

    fn payload(error: ServerCommandError) -> ErrorPayload {
        ErrorPayload::from(error)
    }

    #[test]
    fn error_payload_server_codigos() {
        let cases = [
            (
                ServerCommandError::from(StartError::AlreadyRunning),
                "AlreadyRunning",
            ),
            (
                ServerCommandError::from(StartError::PortBusy {
                    port: 8080,
                    suggestion: None,
                }),
                "PortBusy",
            ),
            (
                ServerCommandError::from(StartError::BinaryNotFound),
                "BinaryNotFound",
            ),
            (
                ServerCommandError::from(StartError::SpawnFailed(io::Error::other("x"))),
                "SpawnFailed",
            ),
            (
                ServerCommandError::from(StopError::NotRunning),
                "NotRunning",
            ),
            (ServerCommandError::NoRuntime, "NoRuntime"),
            (ServerCommandError::ModelNotReady, "ModelNotReady"),
            (
                ServerCommandError::from(LibraryError::UnknownModel),
                "UnknownModel",
            ),
            (
                ServerCommandError::from(LibraryError::Io(io::Error::other("x"))),
                "Io",
            ),
        ];
        for (error, code) in cases {
            let payload = payload(error);
            assert_eq!(payload.code, code);
            assert!(!payload.message.is_empty());
        }
    }

    #[test]
    fn error_payload_puerto_ocupado_mensaje() {
        let error = StartError::PortBusy {
            port: 8080,
            suggestion: Some(8081),
        };
        assert_eq!(payload(error.into()).message, "El puerto 8080 está ocupado");
    }

    #[test]
    fn error_payload_server_sin_detalle_de_io() {
        let spawn = StartError::SpawnFailed(io::Error::other("C:\\secreto"));
        let library = LibraryError::Io(io::Error::other("C:\\secreto"));
        for error in [
            ServerCommandError::from(spawn),
            ServerCommandError::from(library),
        ] {
            let json = serde_json::to_string(&payload(error)).expect("serializa");
            assert!(!json.contains("secreto"));
        }
    }

    #[test]
    fn json_server_state_para_la_ui() {
        let states = [
            ServerState::Stopped,
            ServerState::Starting { port: 8080 },
            ServerState::Ready { port: 8080 },
            ServerState::Stopping,
            ServerState::Error {
                kind: ErrorKind::PortBusy,
                message: "m".to_owned(),
                suggested_port: Some(8081),
            },
        ];
        let values: Vec<_> = states
            .iter()
            .map(|state| serde_json::to_value(state).expect("serializa"))
            .collect();
        assert_eq!(
            values,
            vec![
                json!("Stopped"),
                json!({"Starting": {"port": 8080}}),
                json!({"Ready": {"port": 8080}}),
                json!("Stopping"),
                json!({"Error": {"kind": "PortBusy", "message": "m", "suggested_port": 8081}}),
            ]
        );
    }

    fn log_line() -> LogLine {
        LogLine {
            seq: 3,
            stream: Stream::Stderr,
            text: "x".to_owned(),
        }
    }

    #[test]
    fn json_log_line_para_la_ui() {
        assert_eq!(
            serde_json::to_value(log_line()).expect("serializa"),
            json!({"seq": 3, "stream": "Stderr", "text": "x"})
        );
    }

    #[test]
    fn json_logs_dto_para_la_ui() {
        let dto = LogsDto {
            lines: vec![log_line()],
            dropped: 500,
        };
        assert_eq!(
            serde_json::to_value(dto).expect("serializa"),
            json!({"lines": [{"seq": 3, "stream": "Stderr", "text": "x"}], "dropped": 500})
        );
    }

    #[test]
    fn json_running_server_para_la_ui() {
        let dto = RunningServerDto {
            model_file: "qwen.gguf".to_owned(),
            ready: true,
            ctx_size: 8192,
            temperature: 0.8,
        };
        let text = serde_json::to_string(&dto).expect("serializa");
        assert!(text.contains("\"temperature\":0.8"), "{text}");
        assert_eq!(
            serde_json::to_value(dto).expect("serializa"),
            json!({"model_file": "qwen.gguf", "ready": true, "ctx_size": 8192, "temperature": 0.8})
        );
    }

    #[test]
    fn dto_desde_running_server() {
        let running = RunningServer {
            port: 8080,
            ready: false,
            profile: ModelProfile {
                ctx_size: 4096,
                temperature: 0.3,
                ..ModelProfile::default()
            },
            model_file: "a.gguf".to_owned(),
        };
        let dto = RunningServerDto::from(running);
        assert_eq!(dto.model_file, "a.gguf");
        assert!(!dto.ready);
        assert_eq!(dto.ctx_size, 4096);
        assert_eq!(dto.temperature, 0.3);
    }

    fn entry(status: ModelStatus) -> LibraryEntry {
        LibraryEntry {
            id: "a.gguf".to_owned(),
            display_name: "a".to_owned(),
            origin: Origin::Local,
            files: vec![PathBuf::from("a-1.gguf"), PathBuf::from("a-2.gguf")],
            total_bytes: 0,
            shards: 2,
            summary: None,
            status,
        }
    }

    #[test]
    fn un_modelo_listo_se_lanza_con_el_primer_shard() {
        let entry = entry(ModelStatus::Ready);
        let path = launchable_model(&entry).expect("modelo listo");
        assert_eq!(path, PathBuf::from("a-1.gguf"));
    }

    #[test]
    fn un_modelo_que_no_esta_listo_no_se_lanza() {
        let statuses = [
            ModelStatus::Incomplete { missing: vec![2] },
            ModelStatus::Invalid {
                reason: "x".to_owned(),
            },
            ModelStatus::Missing,
        ];
        for status in statuses {
            let entry = entry(status);
            let result = launchable_model(&entry);
            assert!(matches!(result, Err(ServerCommandError::ModelNotReady)));
        }
    }

    #[test]
    fn el_endpoint_solo_existe_en_ready() {
        assert_eq!(
            endpoint_of(&ServerState::Ready { port: 8080 }),
            Some("http://127.0.0.1:8080/v1".to_owned())
        );
        let others = [
            ServerState::Stopped,
            ServerState::Starting { port: 8080 },
            ServerState::Stopping,
        ];
        for state in others {
            assert_eq!(endpoint_of(&state), None);
        }
    }

    /// Cadena de estados real sobre un `mock_app` y un directorio temporal, sin red ni procesos.
    fn server_state_in(base: &Path) -> ServerAppState {
        let app = tauri::test::mock_app();
        let runtime = super::super::runtime::production_state(base).expect("runtime");
        let hf = super::super::hf::production_state().expect("hf");
        let downloads = super::super::downloads::production_state(
            base,
            base.join("models"),
            Vec::new(),
            hf.service(),
            app.handle().clone(),
        )
        .expect("descargas");
        let settings = app_llama_core::config::SettingsStore::load(base).expect("ajustes");
        let library = super::super::library::production_state(base, settings, downloads.manager())
            .expect("biblioteca");
        let profiles = super::super::profiles::production_state(base, library).expect("perfiles");
        production_state(runtime.manager(), profiles, app.handle().clone()).expect("servidor")
    }

    #[test]
    fn running_sin_servidor_es_none() {
        let base = tempfile::tempdir().expect("tempdir");
        let state = server_state_in(base.path());
        assert_eq!(tauri::async_runtime::block_on(state.running()), None);
    }

    #[test]
    fn server_running_sin_servidor_es_none() {
        let base = tempfile::tempdir().expect("tempdir");
        let state = server_state_in(base.path());
        let dto = tauri::async_runtime::block_on(state.running()).map(RunningServerDto::from);
        assert!(dto.is_none());
    }

    fn start_error(base: &Path) -> ErrorPayload {
        let state = server_state_in(base);
        let result = tauri::async_runtime::block_on(start_server(&state, "a.gguf".to_owned()));
        ErrorPayload::from(result.expect_err("no debe arrancar"))
    }

    #[test]
    fn server_start_sin_runtime_devuelve_no_runtime() {
        let base = tempfile::tempdir().expect("tempdir");
        let error = start_error(base.path());
        assert_eq!(error.code, "NoRuntime");
        assert_eq!(error.message, "No hay un runtime de llama.cpp instalado");
    }

    #[test]
    fn server_start_con_estado_del_runtime_ilegible_devuelve_io() {
        let base = tempfile::tempdir().expect("tempdir");
        std::fs::create_dir_all(base.path().join("runtime").join("runtime.json"))
            .expect("estado ilegible");
        let error = start_error(base.path());
        assert_eq!(error.code, "Io");
        assert_eq!(error.message, "Error de acceso al disco");
    }

    #[test]
    fn el_sink_emite_estado_y_logs_a_la_ui() {
        let app = tauri::test::mock_app();
        let received = Arc::new(Mutex::new(Vec::new()));
        for event in ["server://status", "server://log"] {
            let received = Arc::clone(&received);
            app.listen(event, move |e| {
                received
                    .lock()
                    .expect("lock")
                    .push((event, e.payload().to_owned()));
            });
        }
        let sink = TauriServerSink::new(app.handle().clone());
        sink.on_state(&ServerState::Ready { port: 8080 });
        sink.on_log(&log_line());
        assert_eq!(
            *received.lock().expect("lock"),
            vec![
                ("server://status", r#"{"Ready":{"port":8080}}"#.to_owned()),
                (
                    "server://log",
                    r#"{"seq":3,"stream":"Stderr","text":"x"}"#.to_owned()
                ),
            ]
        );
    }
}
