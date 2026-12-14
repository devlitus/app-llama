//! Comandos Tauri del historial de conversaciones. La UI decide cuándo guardar y
//! Rust hace todo el trabajo con datos.
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use app_llama_core::history::{
    ConversationDetail, ConversationSummary, HistoryError, HistoryStore, NewTurn, OpenOptions,
    SystemWallClock, TurnOutcome, TurnStarted, WallClock,
};
use app_llama_core::server::RunningServer;
use serde::Serialize;
use tauri::State;

use super::error::ErrorPayload;
use super::server::ServerAppState;

const HISTORY_FILE: &str = "history.db";
const PRODUCTION_BUSY_TIMEOUT: Duration = Duration::from_millis(2000);

impl From<HistoryError> for ErrorPayload {
    fn from(error: HistoryError) -> Self {
        let (code, message) = match error {
            HistoryError::Busy => (
                "HistoryBusy",
                "El historial está en uso por otra instancia de la app",
            ),
            HistoryError::NotFound => ("HistoryNotFound", "La conversación ya no existe"),
            HistoryError::InvalidTitle => (
                "InvalidTitle",
                "El título debe tener entre 1 y 120 caracteres",
            ),
            HistoryError::InvalidTurn => ("InvalidTurn", "Operación no válida sobre el historial"),
            HistoryError::NewerSchema { .. }
            | HistoryError::Corrupt
            | HistoryError::Sqlite(_)
            | HistoryError::Io(_) => ("HistoryWrite", "No se pudo acceder al historial"),
        };
        Self {
            code,
            message: message.to_owned(),
        }
    }
}

fn unavailable() -> ErrorPayload {
    ErrorPayload {
        code: "HistoryUnavailable",
        message: "El historial no está disponible".to_owned(),
    }
}

/// Estado del historial: si la BD no se pudo abrir la app arranca igual y los
/// comandos responden `HistoryUnavailable`.
#[derive(Clone)]
pub enum HistoryAppState {
    Available {
        store: Arc<Mutex<HistoryStore>>,
        recovered: bool,
    },
    Unavailable,
}

/// Estado del historial tal como lo ve la UI.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct HistoryStatusDto {
    pub available: bool,
    pub recovered: bool,
}

impl HistoryAppState {
    fn status(&self) -> HistoryStatusDto {
        match self {
            Self::Available { recovered, .. } => HistoryStatusDto {
                available: true,
                recovered: *recovered,
            },
            Self::Unavailable => HistoryStatusDto {
                available: false,
                recovered: false,
            },
        }
    }
}

pub fn production_state(local_data_dir: &Path) -> HistoryAppState {
    state_in(
        local_data_dir,
        OpenOptions {
            busy_timeout: PRODUCTION_BUSY_TIMEOUT,
        },
        Box::new(SystemWallClock),
    )
}

fn state_in(dir: &Path, options: OpenOptions, clock: Box<dyn WallClock>) -> HistoryAppState {
    match HistoryStore::open(&dir.join(HISTORY_FILE), options, clock) {
        Ok(opened) => HistoryAppState::Available {
            store: Arc::new(Mutex::new(opened.store)),
            recovered: opened.recovered,
        },
        Err(_) => HistoryAppState::Unavailable,
    }
}

async fn run_history<T, F>(state: &HistoryAppState, task: F) -> Result<T, ErrorPayload>
where
    T: Send + 'static,
    F: FnOnce(&mut HistoryStore) -> Result<T, HistoryError> + Send + 'static,
{
    let HistoryAppState::Available { store, .. } = state else {
        return Err(unavailable());
    };
    let store = Arc::clone(store);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = store
            .lock()
            .map_err(|_| HistoryError::Sqlite("mutex envenenado".to_owned()))?;
        task(&mut guard)
    })
    .await;
    match joined {
        Ok(result) => Ok(result?),
        Err(join_error) => Err(HistoryError::Sqlite(join_error.to_string()).into()),
    }
}

async fn start_turn_with(
    state: &HistoryAppState,
    running: Option<RunningServer>,
    conversation_id: Option<i64>,
    user_content: String,
) -> Result<TurnStarted, ErrorPayload> {
    let turn = NewTurn {
        conversation_id,
        model_file: running.map(|server| server.model_file),
        user_content,
    };
    run_history(state, move |store| store.start_turn(turn)).await
}

#[tauri::command]
pub async fn history_status(
    state: State<'_, HistoryAppState>,
) -> Result<HistoryStatusDto, ErrorPayload> {
    Ok(state.status())
}

#[tauri::command]
pub async fn history_list(
    state: State<'_, HistoryAppState>,
) -> Result<Vec<ConversationSummary>, ErrorPayload> {
    run_history(state.inner(), |store| store.list()).await
}

#[tauri::command]
pub async fn history_open(
    state: State<'_, HistoryAppState>,
    id: i64,
) -> Result<ConversationDetail, ErrorPayload> {
    run_history(state.inner(), move |store| store.conversation(id)).await
}

#[tauri::command]
pub async fn history_start_turn(
    state: State<'_, HistoryAppState>,
    server: State<'_, ServerAppState>,
    conversation_id: Option<i64>,
    user_content: String,
) -> Result<TurnStarted, ErrorPayload> {
    let running = server.running().await;
    start_turn_with(state.inner(), running, conversation_id, user_content).await
}

#[tauri::command]
pub async fn history_finish_turn(
    state: State<'_, HistoryAppState>,
    assistant_message_id: i64,
    outcome: TurnOutcome,
) -> Result<(), ErrorPayload> {
    run_history(state.inner(), move |store| {
        store.finish_turn(assistant_message_id, &outcome)
    })
    .await
}

#[tauri::command]
pub async fn history_discard_turn(
    state: State<'_, HistoryAppState>,
    assistant_message_id: i64,
) -> Result<(), ErrorPayload> {
    run_history(state.inner(), move |store| {
        store.discard_turn(assistant_message_id)
    })
    .await
}

#[tauri::command]
pub async fn history_rename(
    state: State<'_, HistoryAppState>,
    id: i64,
    title: String,
) -> Result<ConversationSummary, ErrorPayload> {
    run_history(state.inner(), move |store| store.rename(id, &title)).await
}

#[tauri::command]
pub async fn history_delete(
    state: State<'_, HistoryAppState>,
    id: i64,
) -> Result<(), ErrorPayload> {
    run_history(state.inner(), move |store| store.delete(id)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use app_llama_core::config::ModelProfile;
    use serde_json::json;
    use std::fs;
    use std::future::Future;

    struct FixedClock;

    impl WallClock for FixedClock {
        fn now_ms(&self) -> i64 {
            1000
        }
    }

    fn state_at(dir: &Path) -> HistoryAppState {
        state_in(
            dir,
            OpenOptions {
                busy_timeout: Duration::ZERO,
            },
            Box::new(FixedClock),
        )
    }

    fn block_on<T>(future: impl Future<Output = T>) -> T {
        tauri::async_runtime::block_on(future)
    }

    fn running(model_file: &str) -> RunningServer {
        RunningServer {
            port: 8080,
            ready: true,
            profile: ModelProfile::default(),
            model_file: model_file.to_owned(),
        }
    }

    #[test]
    fn estado_disponible_en_directorio_nuevo() {
        let dir = tempfile::tempdir().expect("tempdir");
        assert_eq!(
            state_at(&dir.path().join("nuevo")).status(),
            HistoryStatusDto {
                available: true,
                recovered: false
            }
        );
    }

    #[test]
    fn estado_recuperado_con_bd_corrupta() {
        let dir = tempfile::tempdir().expect("tempdir");
        fs::write(dir.path().join(HISTORY_FILE), b"no soy sqlite").expect("escribe");
        assert_eq!(
            state_at(dir.path()).status(),
            HistoryStatusDto {
                available: true,
                recovered: true
            }
        );
    }

    #[test]
    fn estado_no_disponible_con_bd_mas_nueva() {
        let dir = tempfile::tempdir().expect("tempdir");
        let conn = rusqlite::Connection::open(dir.path().join(HISTORY_FILE)).expect("abre");
        conn.pragma_update(None, "user_version", 99)
            .expect("version");
        drop(conn);
        let state = state_at(dir.path());
        assert_eq!(
            state.status(),
            HistoryStatusDto {
                available: false,
                recovered: false
            }
        );
        let error = block_on(run_history(&state, |store| store.list())).expect_err("no disponible");
        assert_eq!(error.code, "HistoryUnavailable");
        assert_eq!(error.message, "El historial no está disponible");
    }

    #[test]
    fn estado_no_disponible_no_impide_arrancar() {
        let dir = tempfile::tempdir().expect("tempdir");
        fs::create_dir(dir.path().join(HISTORY_FILE)).expect("directorio");
        let state = state_at(dir.path());
        assert!(matches!(state, HistoryAppState::Unavailable));
        assert!(!state.status().available);
    }

    #[test]
    fn inicio_de_turno_con_servidor_guarda_su_modelo() {
        let dir = tempfile::tempdir().expect("tempdir");
        let state = state_at(dir.path());
        let started = block_on(start_turn_with(
            &state,
            Some(running("qwen.gguf")),
            None,
            "Hola".to_owned(),
        ))
        .expect("inicia");
        assert_eq!(
            started.conversation.model_file.as_deref(),
            Some("qwen.gguf")
        );
    }

    #[test]
    fn inicio_de_turno_sin_servidor_guarda_modelo_nulo() {
        let dir = tempfile::tempdir().expect("tempdir");
        let state = state_at(dir.path());
        let started =
            block_on(start_turn_with(&state, None, None, "Hola".to_owned())).expect("inicia");
        assert_eq!(started.conversation.model_file, None);
    }

    #[test]
    fn los_comandos_operan_sobre_el_mismo_almacen() {
        let dir = tempfile::tempdir().expect("tempdir");
        let state = state_at(dir.path());
        let started =
            block_on(start_turn_with(&state, None, None, "Hola".to_owned())).expect("inicia");
        let id = started.conversation.id;
        let renamed = block_on(run_history(&state, move |store| store.rename(id, "Nuevo")))
            .expect("renombra");
        assert_eq!(renamed.title, "Nuevo");
        let listed = block_on(run_history(&state, |store| store.list())).expect("lista");
        assert_eq!(listed, vec![renamed]);
    }

    #[test]
    fn un_error_del_almacen_llega_como_payload() {
        let dir = tempfile::tempdir().expect("tempdir");
        let state = state_at(dir.path());
        let error =
            block_on(run_history(&state, |store| store.conversation(99))).expect_err("no existe");
        assert_eq!(error.code, "HistoryNotFound");
    }

    #[test]
    fn mutex_envenenado_es_history_write() {
        let store = HistoryStore::open_in_memory(Box::new(FixedClock)).expect("memoria");
        let shared = Arc::new(Mutex::new(store));
        let poisoner = Arc::clone(&shared);
        let task = std::thread::spawn(move || {
            let _guard = poisoner.lock().expect("lock");
            panic!("fallo simulado");
        });
        assert!(task.join().is_err());
        let state = HistoryAppState::Available {
            store: shared,
            recovered: false,
        };
        let error = block_on(run_history(&state, |store| store.list())).expect_err("envenenado");
        assert_eq!(error.code, "HistoryWrite");
    }

    #[test]
    fn error_payload_historial_codigos() {
        let cases = [
            (
                HistoryError::Busy,
                "HistoryBusy",
                "El historial está en uso por otra instancia de la app",
            ),
            (
                HistoryError::NotFound,
                "HistoryNotFound",
                "La conversación ya no existe",
            ),
            (
                HistoryError::InvalidTitle,
                "InvalidTitle",
                "El título debe tener entre 1 y 120 caracteres",
            ),
            (
                HistoryError::InvalidTurn,
                "InvalidTurn",
                "Operación no válida sobre el historial",
            ),
            (
                HistoryError::NewerSchema {
                    found: 99,
                    supported: 1,
                },
                "HistoryWrite",
                "No se pudo acceder al historial",
            ),
            (
                HistoryError::Corrupt,
                "HistoryWrite",
                "No se pudo acceder al historial",
            ),
            (
                HistoryError::Sqlite("x".to_owned()),
                "HistoryWrite",
                "No se pudo acceder al historial",
            ),
            (
                HistoryError::Io("x".to_owned()),
                "HistoryWrite",
                "No se pudo acceder al historial",
            ),
        ];
        for (error, code, message) in cases {
            let payload = ErrorPayload::from(error);
            assert_eq!(payload.code, code);
            assert_eq!(payload.message, message);
        }
    }

    #[test]
    fn error_payload_historial_sin_detalle() {
        let errors = [
            HistoryError::Sqlite("C:\\secreto\\history.db".to_owned()),
            HistoryError::Io("C:\\secreto\\history.db".to_owned()),
        ];
        for error in errors {
            let text = serde_json::to_string(&ErrorPayload::from(error)).expect("serializa");
            assert!(!text.contains("secreto"));
            assert!(!text.contains("history.db"));
        }
    }

    #[test]
    fn json_estado_del_historial_para_la_ui() {
        let dto = HistoryStatusDto {
            available: true,
            recovered: false,
        };
        assert_eq!(
            serde_json::to_value(dto).expect("serializa"),
            json!({"available": true, "recovered": false})
        );
    }
}
