use rusqlite::Connection;

use super::HistoryError;

const MIGRATIONS: &[&str] = &[
    "CREATE TABLE conversations (
  id         INTEGER PRIMARY KEY,
  title      TEXT    NOT NULL,
  model_file TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX conversations_by_updated ON conversations(updated_at DESC, id DESC);

CREATE TABLE messages (
  id              INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,
  role            TEXT    NOT NULL CHECK (role IN ('user', 'assistant')),
  content         TEXT    NOT NULL,
  reasoning       TEXT    NOT NULL DEFAULT '',
  state           TEXT    NOT NULL CHECK (state IN ('complete','streaming','stopped','interrupted','error')),
  error           TEXT,
  finish_reason   TEXT,
  prompt_n        INTEGER,
  cache_n         INTEGER,
  predicted_n     INTEGER,
  predicted_ms    INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE UNIQUE INDEX messages_by_conversation ON messages(conversation_id, seq);",
];

/// Aplica las migraciones pendientes, cada una en su propia transacción
/// junto con la subida de `user_version`.
pub fn migrate(conn: &mut Connection) -> Result<(), HistoryError> {
    let applied = ensure_supported_version(conn)?;
    for (sql, version) in MIGRATIONS
        .iter()
        .zip(1..)
        .skip_while(|(_, v)| *v <= applied)
    {
        apply(conn, sql, version)?;
    }
    Ok(())
}

/// Devuelve la versión aplicada, o `NewerSchema` si la BD es de una app más nueva.
/// Solo lee, así que se puede llamar antes de tocar el fichero.
pub(super) fn ensure_supported_version(conn: &Connection) -> Result<u32, HistoryError> {
    let supported = supported_version();
    let applied: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if applied > supported {
        return Err(HistoryError::NewerSchema {
            found: applied,
            supported,
        });
    }
    Ok(applied)
}

fn supported_version() -> u32 {
    u32::try_from(MIGRATIONS.len()).unwrap_or(u32::MAX)
}

fn apply(conn: &mut Connection, sql: &str, version: u32) -> Result<(), HistoryError> {
    let tx = conn.transaction()?;
    tx.execute_batch(sql)?;
    tx.pragma_update(None, "user_version", version)?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::history::HistoryError;
    use rusqlite::Connection;

    fn user_version(conn: &Connection) -> u32 {
        conn.pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap()
    }

    fn master(conn: &Connection) -> Vec<(String, String)> {
        let mut stmt = conn
            .prepare("SELECT name, sql FROM sqlite_master ORDER BY name")
            .unwrap();
        stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    fn migrated() -> Connection {
        let mut conn = Connection::open_in_memory().unwrap();
        migrate(&mut conn).unwrap();
        conn
    }

    fn insert_conversation(conn: &Connection) {
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at) VALUES (1, 'Hola', 0, 0)",
            [],
        )
        .unwrap();
    }

    fn insert_message(
        conn: &Connection,
        seq: i64,
        role: &str,
        state: &str,
    ) -> rusqlite::Result<usize> {
        conn.execute(
            "INSERT INTO messages (conversation_id, seq, role, content, state, created_at) \
             VALUES (1, ?1, ?2, 'x', ?3, 0)",
            rusqlite::params![seq, role, state],
        )
    }

    #[test]
    fn migraciones_desde_cero_dejan_version_1() {
        let conn = migrated();

        let names: Vec<String> = master(&conn).into_iter().map(|(name, _)| name).collect();
        for expected in [
            "conversations",
            "messages",
            "conversations_by_updated",
            "messages_by_conversation",
        ] {
            assert!(names.iter().any(|n| n == expected), "falta {expected}");
        }
        assert_eq!(user_version(&conn), 1);
        let columns: Vec<String> = conn
            .prepare("SELECT name FROM pragma_table_info('conversations')")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert!(!columns.contains(&"system_prompt".to_string()));
    }

    #[test]
    fn migraciones_son_idempotentes() {
        let mut conn = Connection::open_in_memory().unwrap();
        assert_eq!(migrate(&mut conn), Ok(()));
        let before = master(&conn);

        assert_eq!(migrate(&mut conn), Ok(()));

        assert_eq!(user_version(&conn), 1);
        assert_eq!(master(&conn), before);
    }

    #[test]
    fn migraciones_rechazan_version_mas_nueva() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", 99).unwrap();

        let result = migrate(&mut conn);

        assert_eq!(
            result,
            Err(HistoryError::NewerSchema {
                found: 99,
                supported: 1
            })
        );
        assert_eq!(user_version(&conn), 99);
        assert_eq!(master(&conn), Vec::<(String, String)>::new());
    }

    #[test]
    fn esquema_rechaza_rol_de_sistema() {
        let conn = migrated();
        insert_conversation(&conn);

        let result = insert_message(&conn, 0, "system", "complete");

        assert!(result.unwrap_err().to_string().contains("CHECK"));
    }

    #[test]
    fn esquema_rechaza_estado_desconocido() {
        let conn = migrated();
        insert_conversation(&conn);

        let result = insert_message(&conn, 0, "user", "pending");

        assert!(result.unwrap_err().to_string().contains("CHECK"));
    }

    #[test]
    fn esquema_seq_unico_por_conversacion() {
        let conn = migrated();
        insert_conversation(&conn);
        insert_message(&conn, 0, "user", "complete").unwrap();

        let result = insert_message(&conn, 0, "assistant", "complete");

        assert!(result.unwrap_err().to_string().contains("UNIQUE"));
    }
}
