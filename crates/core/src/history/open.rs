use std::ffi::OsString;
use std::fs::File;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::Connection;

use super::schema::{ensure_supported_version, migrate};
use super::{HistoryError, HistoryStore, WallClock};

const INTERRUPTED_ERROR: &str = "La app se cerró antes de terminar la respuesta";
const SQLITE_HEADER: &[u8] = b"SQLite format 3\0";
const DB_SIDE_FILES: [&str; 3] = ["", "-wal", "-shm"];

pub struct OpenOptions {
    pub busy_timeout: Duration,
}

pub struct Opened {
    pub store: HistoryStore,
    pub recovered: bool,
}

impl HistoryStore {
    /// Abre (o crea) la BD del historial. Si está corrupta la respalda como
    /// `.bak` y crea una nueva; `Busy` y `NewerSchema` no tocan ningún fichero.
    pub fn open(
        path: &Path,
        options: OpenOptions,
        clock: Box<dyn WallClock>,
    ) -> Result<Opened, HistoryError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(io_error)?;
        }
        let (conn, recovered) = open_or_recover(path, &options)?;
        Ok(Opened {
            store: HistoryStore::from_connection(conn, clock),
            recovered,
        })
    }
}

fn open_or_recover(path: &Path, options: &OpenOptions) -> Result<(Connection, bool), HistoryError> {
    // SQLite borra el `-wal` y el `-shm` al cerrar una conexión que falló, así
    // que un fichero que ni siquiera es SQLite se respalda antes de abrirlo.
    if is_not_sqlite(path)? {
        back_up_database(path)?;
        return Ok((prepare_connection(path, options)?, true));
    }
    match prepare_connection(path, options) {
        Ok(conn) => Ok((conn, false)),
        Err(HistoryError::Corrupt) => {
            back_up_database(path)?;
            Ok((prepare_connection(path, options)?, true))
        }
        Err(error) => Err(error),
    }
}

fn is_not_sqlite(path: &Path) -> Result<bool, HistoryError> {
    let file = match File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(io_error(error)),
    };
    let mut header = Vec::with_capacity(SQLITE_HEADER.len());
    file.take(SQLITE_HEADER.len() as u64)
        .read_to_end(&mut header)
        .map_err(io_error)?;
    Ok(!header.is_empty() && header != SQLITE_HEADER)
}

/// Las comprobaciones de solo lectura van antes de `journal_mode = WAL`
/// porque este reescribe la cabecera del fichero, y una BD más nueva o
/// corrupta no debe modificarse.
fn prepare_connection(path: &Path, options: &OpenOptions) -> Result<Connection, HistoryError> {
    let mut conn = Connection::open(path)?;
    conn.busy_timeout(options.busy_timeout)?;
    check_integrity(&conn)?;
    ensure_supported_version(&conn)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", true)?;
    acquire_exclusive_lock(&conn)?;
    migrate(&mut conn)?;
    repair_interrupted_messages(&conn)?;
    Ok(conn)
}

/// Con `EXCLUSIVE` el bloqueo no se toma hasta el primer acceso, así que se
/// fuerza aquí: migrar o reparar sin él pisaría a otra instancia en marcha.
fn acquire_exclusive_lock(conn: &Connection) -> Result<(), HistoryError> {
    conn.pragma_update(None, "locking_mode", "EXCLUSIVE")?;
    conn.execute_batch("BEGIN IMMEDIATE; COMMIT;")?;
    Ok(())
}

fn check_integrity(conn: &Connection) -> Result<(), HistoryError> {
    let verdict: String = conn.pragma_query_value(None, "quick_check", |row| row.get(0))?;
    if verdict == "ok" {
        Ok(())
    } else {
        Err(HistoryError::Corrupt)
    }
}

/// Un `assistant` que sigue en `streaming` al abrir es de una sesión que se
/// cerró a mitad de respuesta: con texto queda `interrupted`; sin texto, `error`.
fn repair_interrupted_messages(conn: &Connection) -> Result<(), HistoryError> {
    conn.execute(
        "UPDATE messages \
         SET state = CASE WHEN content = '' THEN 'error' ELSE 'interrupted' END, error = ?1 \
         WHERE role = 'assistant' AND state = 'streaming'",
        [INTERRUPTED_ERROR],
    )?;
    Ok(())
}

fn back_up_database(path: &Path) -> Result<(), HistoryError> {
    for suffix in DB_SIDE_FILES {
        let source = with_suffix(path, suffix);
        if source.exists() {
            std::fs::rename(&source, with_suffix(&source, ".bak")).map_err(io_error)?;
        }
    }
    Ok(())
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name: OsString = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn io_error(error: std::io::Error) -> HistoryError {
    HistoryError::Io(error.to_string())
}

#[cfg(test)]
mod tests {
    use std::path::Path;
    use std::time::Duration;

    use rusqlite::Connection;

    use super::*;
    use crate::chat::Role;
    use crate::history::clock::FakeWallClock;
    use crate::history::store::{LIST_SQL, MESSAGES_SQL};
    use crate::history::{MessageState, NewTurn, TurnOutcome};

    const INTERRUPTED: &str = "La app se cerró antes de terminar la respuesta";

    fn open_at(path: &Path) -> Result<Opened, HistoryError> {
        HistoryStore::open(
            path,
            OpenOptions {
                busy_timeout: Duration::ZERO,
            },
            Box::new(FakeWallClock::new(1000)),
        )
    }

    fn new_turn(conversation_id: Option<i64>, text: &str) -> NewTurn {
        NewTurn {
            conversation_id,
            model_file: Some("qwen.gguf".into()),
            user_content: text.into(),
        }
    }

    fn outcome(content: &str, state: MessageState) -> TurnOutcome {
        TurnOutcome {
            content: content.into(),
            reasoning: String::new(),
            state,
            error: None,
            finish_reason: None,
            timings: None,
        }
    }

    fn bak(path: &Path, suffix: &str) -> std::path::PathBuf {
        let mut name = path.file_name().unwrap().to_os_string();
        name.push(suffix);
        path.with_file_name(name)
    }

    fn db_path(dir: &tempfile::TempDir) -> std::path::PathBuf {
        dir.path().join("history.db")
    }

    fn pragma_i64(store: &HistoryStore, name: &str) -> i64 {
        store
            .connection()
            .pragma_query_value(None, name, |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn abrir_crea_directorio_y_fichero() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub").join("history.db");

        let opened = open_at(&path).unwrap();

        assert!(!opened.recovered);
        assert!(path.exists());
    }

    #[test]
    fn ajustes_de_conexion_aplicados() {
        let dir = tempfile::tempdir().unwrap();

        let store = open_at(&db_path(&dir)).unwrap().store;

        let journal_mode: String = store
            .connection()
            .pragma_query_value(None, "journal_mode", |row| row.get(0))
            .unwrap();
        assert_eq!(journal_mode, "wal");
        assert_eq!(pragma_i64(&store, "synchronous"), 1);
        assert_eq!(pragma_i64(&store, "foreign_keys"), 1);
    }

    #[test]
    fn reabrir_fichero_conserva_conversaciones() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let mut store = open_at(&path).unwrap().store;
        for text in ["Primera", "Segunda"] {
            let started = store.start_turn(new_turn(None, text)).unwrap();
            store
                .finish_turn(
                    started.assistant_message_id,
                    &outcome("ok", MessageState::Complete),
                )
                .unwrap();
        }
        let list = store.list().unwrap();
        let details: Vec<_> = list
            .iter()
            .map(|summary| store.conversation(summary.id).unwrap())
            .collect();
        drop(store);

        let reopened = open_at(&path).unwrap().store;

        assert_eq!(reopened.list().unwrap(), list);
        for detail in details {
            assert_eq!(reopened.conversation(detail.summary.id).unwrap(), detail);
        }
    }

    #[test]
    fn apertura_repara_mensajes_en_curso() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let mut store = open_at(&path).unwrap().store;
        let with_text = store.start_turn(new_turn(None, "uno")).unwrap();
        let empty = store.start_turn(new_turn(None, "dos")).unwrap();
        store
            .connection()
            .execute(
                "UPDATE messages SET content = 'Ho' WHERE id = ?1",
                [with_text.assistant_message_id],
            )
            .unwrap();
        drop(store);

        let store = open_at(&path).unwrap().store;

        let partial = store.conversation(with_text.conversation.id).unwrap();
        let partial = &partial.messages[1];
        assert_eq!(partial.role, Role::Assistant);
        assert_eq!(partial.state, MessageState::Interrupted);
        assert_eq!(partial.content, "Ho");
        assert_eq!(partial.error.as_deref(), Some(INTERRUPTED));
        let blank = store.conversation(empty.conversation.id).unwrap();
        let blank = &blank.messages[1];
        assert_eq!(blank.state, MessageState::Error);
        assert_eq!(blank.content, "");
        assert_eq!(blank.error.as_deref(), Some(INTERRUPTED));
    }

    #[test]
    fn apertura_no_toca_mensajes_terminados() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let mut store = open_at(&path).unwrap().store;
        for (text, state) in [
            ("a", MessageState::Complete),
            ("b", MessageState::Stopped),
            ("c", MessageState::Error),
        ] {
            let started = store.start_turn(new_turn(None, text)).unwrap();
            store
                .finish_turn(started.assistant_message_id, &outcome("x", state))
                .unwrap();
        }
        let details: Vec<_> = store
            .list()
            .unwrap()
            .iter()
            .map(|summary| store.conversation(summary.id).unwrap())
            .collect();
        drop(store);

        let store = open_at(&path).unwrap().store;

        for detail in details {
            assert_eq!(store.conversation(detail.summary.id).unwrap(), detail);
        }
    }

    #[test]
    fn bd_corrupta_se_respalda_y_se_recrea() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        std::fs::write(&path, b"no soy sqlite").unwrap();

        let mut opened = open_at(&path).unwrap();

        assert!(opened.recovered);
        assert_eq!(std::fs::read(bak(&path, ".bak")).unwrap(), b"no soy sqlite");
        assert_eq!(opened.store.list().unwrap(), vec![]);
        assert!(opened.store.start_turn(new_turn(None, "Hola")).is_ok());
    }

    #[test]
    fn bd_corrupta_respalda_wal_y_shm() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        std::fs::write(&path, b"no soy sqlite").unwrap();
        std::fs::write(bak(&path, "-wal"), b"wal conocido").unwrap();
        std::fs::write(bak(&path, "-shm"), b"shm conocido").unwrap();

        let opened = open_at(&path).unwrap();

        assert!(opened.recovered);
        assert_eq!(std::fs::read(bak(&path, ".bak")).unwrap(), b"no soy sqlite");
        assert_eq!(
            std::fs::read(bak(&path, "-wal.bak")).unwrap(),
            b"wal conocido"
        );
        assert_eq!(
            std::fs::read(bak(&path, "-shm.bak")).unwrap(),
            b"shm conocido"
        );
    }

    #[test]
    fn bd_corrupta_pisa_copia_anterior() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        std::fs::write(&path, b"no soy sqlite").unwrap();
        std::fs::write(bak(&path, ".bak"), b"viejo").unwrap();

        let opened = open_at(&path).unwrap();

        assert!(opened.recovered);
        assert_eq!(std::fs::read(bak(&path, ".bak")).unwrap(), b"no soy sqlite");
    }

    #[test]
    fn bd_de_version_mas_nueva_no_se_toca() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let conn = Connection::open(&path).unwrap();
        conn.pragma_update(None, "user_version", 99).unwrap();
        drop(conn);
        let before = std::fs::read(&path).unwrap();

        let result = open_at(&path);

        assert!(matches!(
            result.err(),
            Some(HistoryError::NewerSchema { found: 99, .. })
        ));
        assert_eq!(std::fs::read(&path).unwrap(), before);
        assert!(!bak(&path, ".bak").exists());
    }

    #[test]
    fn apertura_bloqueada_es_busy_y_no_respalda() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let other = Connection::open(&path).unwrap();
        other
            .execute_batch(
                "PRAGMA locking_mode = EXCLUSIVE; BEGIN IMMEDIATE; \
                 CREATE TABLE t (x INTEGER); INSERT INTO t VALUES (1);",
            )
            .unwrap();

        let result = open_at(&path);

        assert_eq!(result.err(), Some(HistoryError::Busy));
        assert!(!bak(&path, ".bak").exists());
        other.execute_batch("COMMIT").unwrap();
        drop(other);
        let opened = open_at(&path).unwrap();
        assert!(!opened.recovered);
        let rows: i64 = opened
            .store
            .connection()
            .query_row("SELECT COUNT(*) FROM t", [], |row| row.get(0))
            .unwrap();
        assert_eq!(rows, 1);
    }

    #[test]
    fn apertura_con_otro_store_abierto_es_busy_y_no_respalda() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let mut first = open_at(&path).unwrap().store;
        let started = first.start_turn(new_turn(None, "Hola")).unwrap();

        let result = open_at(&path);

        assert_eq!(result.err(), Some(HistoryError::Busy));
        assert!(!bak(&path, ".bak").exists());
        drop(first);
        let opened = open_at(&path).unwrap();
        assert!(!opened.recovered);
        assert_eq!(opened.store.list().unwrap(), vec![started.conversation]);
    }

    #[test]
    fn escritura_con_bd_bloqueada_es_busy() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let mut store = open_at(&path).unwrap().store;
        let other = Connection::open(&path).unwrap();
        other.busy_timeout(Duration::ZERO).unwrap();

        let read = other.query_row("SELECT COUNT(*) FROM conversations", [], |row| {
            row.get::<_, i64>(0)
        });
        let write = other.execute_batch("BEGIN IMMEDIATE");

        assert_eq!(HistoryError::from(read.unwrap_err()), HistoryError::Busy);
        assert_eq!(HistoryError::from(write.unwrap_err()), HistoryError::Busy);
        let started = store.start_turn(new_turn(None, "Hola")).unwrap();
        drop(store);
        let seen: i64 = other
            .query_row("SELECT COUNT(*) FROM conversations", [], |row| row.get(0))
            .unwrap();
        assert_eq!(seen, 1);
        assert_eq!(started.conversation.title, "Hola");
    }

    #[test]
    fn segunda_apertura_no_repara_turno_en_curso() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        let mut first = open_at(&path).unwrap().store;
        let started = first.start_turn(new_turn(None, "Hola")).unwrap();
        first
            .connection()
            .execute(
                "UPDATE messages SET content = 'Ho' WHERE id = ?1",
                [started.assistant_message_id],
            )
            .unwrap();

        let second = open_at(&path);

        assert_eq!(second.err(), Some(HistoryError::Busy));
        first
            .finish_turn(
                started.assistant_message_id,
                &outcome("Hola", MessageState::Complete),
            )
            .unwrap();
        let detail = first.conversation(started.conversation.id).unwrap();
        assert_eq!(detail.messages[1].state, MessageState::Complete);
        assert_eq!(detail.messages[1].content, "Hola");
        assert_eq!(detail.messages[1].error, None);
        drop(first);
        let reopened = open_at(&path).unwrap().store;
        let detail = reopened.conversation(started.conversation.id).unwrap();
        assert_eq!(detail.messages[1].state, MessageState::Complete);
    }

    #[test]
    fn bloqueo_se_adquiere_sin_escrituras_pendientes() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        drop(open_at(&path).unwrap().store);

        let first = open_at(&path).unwrap().store;
        let second = open_at(&path);

        assert_eq!(second.err(), Some(HistoryError::Busy));
        drop(first);
    }

    #[test]
    fn ajustes_incluyen_bloqueo_exclusivo() {
        let dir = tempfile::tempdir().unwrap();

        let store = open_at(&db_path(&dir)).unwrap().store;

        let mode: String = store
            .connection()
            .pragma_query_value(None, "locking_mode", |row| row.get(0))
            .unwrap();
        assert_eq!(mode, "exclusive");
    }

    #[test]
    fn fichero_vacio_es_bd_nueva() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_path(&dir);
        std::fs::write(&path, b"").unwrap();

        let mut opened = open_at(&path).unwrap();

        assert!(!opened.recovered);
        assert!(!bak(&path, ".bak").exists());
        assert!(opened.store.start_turn(new_turn(None, "Hola")).is_ok());
    }

    #[test]
    fn plan_de_consulta_usa_indices() {
        let dir = tempfile::tempdir().unwrap();
        let store = open_at(&db_path(&dir)).unwrap().store;

        let messages = query_plan(&store, MESSAGES_SQL, 1);
        let list = query_plan(&store, LIST_SQL, 0);

        assert!(messages.contains("messages_by_conversation"), "{messages}");
        assert!(!messages.contains("SCAN messages"), "{messages}");
        assert!(list.contains("conversations_by_updated"), "{list}");
        assert!(!list.contains("USE TEMP B-TREE"), "{list}");
    }

    fn query_plan(store: &HistoryStore, sql: &str, params: usize) -> String {
        let mut stmt = store
            .connection()
            .prepare(&format!("EXPLAIN QUERY PLAN {sql}"))
            .unwrap();
        let bound: Vec<i64> = vec![1; params];
        stmt.query_map(rusqlite::params_from_iter(bound), |row| {
            row.get::<_, String>(3)
        })
        .unwrap()
        .map(Result::unwrap)
        .collect::<Vec<_>>()
        .join("\n")
    }
}
