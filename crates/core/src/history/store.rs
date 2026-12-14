use rusqlite::{Connection, Row, Transaction, params};

use super::schema::migrate;
use super::{
    ConversationDetail, ConversationSummary, HistoryError, MessageState, NewTurn, StoredMessage,
    TurnOutcome, TurnStarted, WallClock, auto_title, validate_title,
};
use crate::chat::{Role, Timings};

const SUMMARY_COLUMNS: &str = "id, title, model_file, created_at, updated_at";
pub(crate) const LIST_SQL: &str = "SELECT id, title, model_file, created_at, updated_at \
     FROM conversations ORDER BY updated_at DESC, id DESC";
pub(crate) const MESSAGES_SQL: &str = "SELECT id, role, content, reasoning, state, error, \
     finish_reason, prompt_n, cache_n, predicted_n, predicted_ms \
     FROM messages WHERE conversation_id = ?1 ORDER BY seq ASC";

pub struct HistoryStore {
    conn: Connection,
    clock: Box<dyn WallClock>,
}

impl HistoryStore {
    pub(super) fn from_connection(conn: Connection, clock: Box<dyn WallClock>) -> Self {
        Self { conn, clock }
    }

    #[cfg(test)]
    pub(super) fn connection(&self) -> &Connection {
        &self.conn
    }

    pub fn open_in_memory(clock: Box<dyn WallClock>) -> Result<Self, HistoryError> {
        let mut conn = Connection::open_in_memory()?;
        conn.pragma_update(None, "foreign_keys", true)?;
        migrate(&mut conn)?;
        Ok(Self::from_connection(conn, clock))
    }

    pub fn start_turn(&mut self, turn: NewTurn) -> Result<TurnStarted, HistoryError> {
        if turn.user_content.trim().is_empty() {
            return Err(HistoryError::InvalidTurn);
        }
        let now = self.clock.now_ms();
        let tx = self.conn.transaction()?;
        let conversation_id = match turn.conversation_id {
            Some(id) => touch_conversation(&tx, id, now, turn.model_file.as_deref())?,
            None => create_conversation(&tx, &turn, now)?,
        };
        let next_seq: i64 = tx
            .prepare_cached(
                "SELECT COALESCE(MAX(seq), -1) + 1 FROM messages WHERE conversation_id = ?1",
            )?
            .query_row([conversation_id], |row| row.get(0))?;
        let user_message_id = insert_message(
            &tx,
            conversation_id,
            next_seq,
            Role::User,
            &turn.user_content,
            MessageState::Complete,
            now,
        )?;
        let assistant_message_id = insert_message(
            &tx,
            conversation_id,
            next_seq + 1,
            Role::Assistant,
            "",
            MessageState::Streaming,
            now,
        )?;
        let conversation = select_summary(&tx, conversation_id)?;
        tx.commit()?;
        Ok(TurnStarted {
            conversation,
            user_message_id,
            assistant_message_id,
        })
    }

    pub fn finish_turn(
        &mut self,
        assistant_id: i64,
        outcome: &TurnOutcome,
    ) -> Result<(), HistoryError> {
        if outcome.state == MessageState::Streaming {
            return Err(HistoryError::InvalidTurn);
        }
        let predicted_ms = outcome
            .timings
            .map(|t| i64::try_from(t.predicted_ms))
            .transpose()
            .map_err(|_| HistoryError::InvalidTurn)?;
        let now = self.clock.now_ms();
        let tx = self.conn.transaction()?;
        let (conversation_id, role, state) = select_message_header(&tx, assistant_id)?;
        if role != role_sql(Role::Assistant) || state != MessageState::Streaming.as_sql() {
            return Err(HistoryError::InvalidTurn);
        }
        tx.prepare_cached(
            "UPDATE messages SET content = ?1, reasoning = ?2, state = ?3, error = ?4, \
             finish_reason = ?5, prompt_n = ?6, cache_n = ?7, predicted_n = ?8, predicted_ms = ?9 \
             WHERE id = ?10",
        )?
        .execute(params![
            outcome.content,
            outcome.reasoning,
            outcome.state.as_sql(),
            outcome.error,
            outcome.finish_reason,
            outcome.timings.map(|t| i64::from(t.prompt_n)),
            outcome.timings.map(|t| i64::from(t.cache_n)),
            outcome.timings.map(|t| i64::from(t.predicted_n)),
            predicted_ms,
            assistant_id,
        ])?;
        tx.prepare_cached("UPDATE conversations SET updated_at = ?1 WHERE id = ?2")?
            .execute(params![now, conversation_id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn discard_turn(&mut self, assistant_id: i64) -> Result<(), HistoryError> {
        let tx = self.conn.transaction()?;
        let (conversation_id, role, _) = select_message_header(&tx, assistant_id)?;
        let seq: i64 = tx
            .prepare_cached("SELECT seq FROM messages WHERE id = ?1")?
            .query_row([assistant_id], |row| row.get(0))?;
        let last_seq: i64 = tx
            .prepare_cached("SELECT MAX(seq) FROM messages WHERE conversation_id = ?1")?
            .query_row([conversation_id], |row| row.get(0))?;
        if role != role_sql(Role::Assistant) || seq != last_seq {
            return Err(HistoryError::InvalidTurn);
        }
        tx.prepare_cached("DELETE FROM messages WHERE conversation_id = ?1 AND seq IN (?2, ?3)")?
            .execute(params![conversation_id, seq - 1, seq])?;
        tx.commit()?;
        Ok(())
    }

    pub fn list(&self) -> Result<Vec<ConversationSummary>, HistoryError> {
        let mut stmt = self.conn.prepare_cached(LIST_SQL)?;
        let rows = stmt.query_map([], summary_from_row)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn conversation(&self, id: i64) -> Result<ConversationDetail, HistoryError> {
        let summary = select_summary(&self.conn, id)?;
        let mut stmt = self.conn.prepare_cached(MESSAGES_SQL)?;
        let messages = stmt
            .query_map([id], message_from_row)?
            .collect::<Result<Result<Vec<_>, _>, _>>()??;
        Ok(ConversationDetail { summary, messages })
    }

    pub fn rename(&mut self, id: i64, title: &str) -> Result<ConversationSummary, HistoryError> {
        let title = validate_title(title)?;
        let changed = self
            .conn
            .prepare_cached("UPDATE conversations SET title = ?1 WHERE id = ?2")?
            .execute(params![title, id])?;
        if changed == 0 {
            return Err(HistoryError::NotFound);
        }
        select_summary(&self.conn, id)
    }

    pub fn delete(&mut self, id: i64) -> Result<(), HistoryError> {
        let changed = self
            .conn
            .prepare_cached("DELETE FROM conversations WHERE id = ?1")?
            .execute([id])?;
        if changed == 0 {
            return Err(HistoryError::NotFound);
        }
        Ok(())
    }
}

fn role_sql(role: Role) -> &'static str {
    match role {
        Role::System => "system",
        Role::User => "user",
        Role::Assistant => "assistant",
    }
}

fn role_from_sql(value: &str) -> Result<Role, HistoryError> {
    match value {
        "user" => Ok(Role::User),
        "assistant" => Ok(Role::Assistant),
        other => Err(HistoryError::Sqlite(format!(
            "rol de mensaje desconocido: {other}"
        ))),
    }
}

fn create_conversation(tx: &Transaction, turn: &NewTurn, now: i64) -> Result<i64, HistoryError> {
    tx.prepare_cached(
        "INSERT INTO conversations (title, model_file, created_at, updated_at) \
         VALUES (?1, ?2, ?3, ?3)",
    )?
    .execute(params![
        auto_title(&turn.user_content),
        turn.model_file,
        now
    ])?;
    Ok(tx.last_insert_rowid())
}

fn touch_conversation(
    tx: &Transaction,
    id: i64,
    now: i64,
    model_file: Option<&str>,
) -> Result<i64, HistoryError> {
    let changed = tx
        .prepare_cached("UPDATE conversations SET updated_at = ?1, model_file = ?2 WHERE id = ?3")?
        .execute(params![now, model_file, id])?;
    if changed == 0 {
        return Err(HistoryError::NotFound);
    }
    Ok(id)
}

fn insert_message(
    tx: &Transaction,
    conversation_id: i64,
    seq: i64,
    role: Role,
    content: &str,
    state: MessageState,
    now: i64,
) -> Result<i64, HistoryError> {
    tx.prepare_cached(
        "INSERT INTO messages (conversation_id, seq, role, content, state, created_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?
    .execute(params![
        conversation_id,
        seq,
        role_sql(role),
        content,
        state.as_sql(),
        now
    ])?;
    Ok(tx.last_insert_rowid())
}

fn select_message_header(
    conn: &Connection,
    message_id: i64,
) -> Result<(i64, String, String), HistoryError> {
    Ok(conn
        .prepare_cached("SELECT conversation_id, role, state FROM messages WHERE id = ?1")?
        .query_row([message_id], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?))
        })?)
}

fn select_summary(conn: &Connection, id: i64) -> Result<ConversationSummary, HistoryError> {
    Ok(conn
        .prepare_cached(&format!(
            "SELECT {SUMMARY_COLUMNS} FROM conversations WHERE id = ?1"
        ))?
        .query_row([id], summary_from_row)?)
}

fn summary_from_row(row: &Row) -> rusqlite::Result<ConversationSummary> {
    Ok(ConversationSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        model_file: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

fn message_from_row(row: &Row) -> rusqlite::Result<Result<StoredMessage, HistoryError>> {
    let role: String = row.get(1)?;
    let state: String = row.get(4)?;
    let timings = timings_from_row(row)?;
    Ok(build_message(row, &role, &state, timings))
}

fn build_message(
    row: &Row,
    role: &str,
    state: &str,
    timings: Option<Timings>,
) -> Result<StoredMessage, HistoryError> {
    Ok(StoredMessage {
        id: row.get(0)?,
        role: role_from_sql(role)?,
        content: row.get(2)?,
        reasoning: row.get(3)?,
        state: MessageState::from_sql(state)?,
        error: row.get(5)?,
        finish_reason: row.get(6)?,
        timings,
    })
}

/// Un valor nulo o fuera de rango se lee como "sin timings" en vez de fallar:
/// las métricas son informativas y no deben impedir abrir la conversación.
fn timings_from_row(row: &Row) -> rusqlite::Result<Option<Timings>> {
    let prompt_n: Option<i64> = row.get(7)?;
    let cache_n: Option<i64> = row.get(8)?;
    let predicted_n: Option<i64> = row.get(9)?;
    let predicted_ms: Option<i64> = row.get(10)?;
    let (Some(prompt_n), Some(cache_n), Some(predicted_n), Some(predicted_ms)) =
        (prompt_n, cache_n, predicted_n, predicted_ms)
    else {
        return Ok(None);
    };
    Ok((|| {
        Some(Timings {
            prompt_n: u32::try_from(prompt_n).ok()?,
            cache_n: u32::try_from(cache_n).ok()?,
            predicted_n: u32::try_from(predicted_n).ok()?,
            predicted_ms: u64::try_from(predicted_ms).ok()?,
        })
    })())
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::chat::{Role, Timings};
    use crate::history::clock::FakeWallClock;

    struct SharedClock(Arc<FakeWallClock>);

    impl WallClock for SharedClock {
        fn now_ms(&self) -> i64 {
            self.0.now_ms()
        }
    }

    fn store_at(now_ms: i64) -> (HistoryStore, Arc<FakeWallClock>) {
        let clock = Arc::new(FakeWallClock::new(now_ms));
        let store = HistoryStore::open_in_memory(Box::new(SharedClock(clock.clone()))).unwrap();
        (store, clock)
    }

    fn new_turn(conversation_id: Option<i64>, model: Option<&str>, text: &str) -> NewTurn {
        NewTurn {
            conversation_id,
            model_file: model.map(String::from),
            user_content: text.into(),
        }
    }

    fn complete(content: &str) -> TurnOutcome {
        TurnOutcome {
            content: content.into(),
            reasoning: String::new(),
            state: MessageState::Complete,
            error: None,
            finish_reason: Some("stop".into()),
            timings: None,
        }
    }

    fn full_turn(
        store: &mut HistoryStore,
        conversation_id: Option<i64>,
        text: &str,
    ) -> TurnStarted {
        let started = store
            .start_turn(new_turn(conversation_id, Some("qwen.gguf"), text))
            .unwrap();
        store
            .finish_turn(started.assistant_message_id, &complete("respuesta"))
            .unwrap();
        started
    }

    fn count_messages(store: &HistoryStore) -> i64 {
        store
            .conn
            .query_row("SELECT COUNT(*) FROM messages", [], |row| row.get(0))
            .unwrap()
    }

    fn seqs(store: &HistoryStore, conversation_id: i64) -> Vec<i64> {
        store
            .conn
            .prepare("SELECT seq FROM messages WHERE conversation_id = ?1 ORDER BY seq")
            .unwrap()
            .query_map([conversation_id], |row| row.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    #[test]
    fn inicio_de_turno_crea_conversacion_y_par() {
        let (mut store, _) = store_at(1000);

        let started = store
            .start_turn(new_turn(None, Some("qwen.gguf"), "Hola"))
            .unwrap();

        assert_eq!(
            started.conversation,
            ConversationSummary {
                id: started.conversation.id,
                title: "Hola".into(),
                model_file: Some("qwen.gguf".into()),
                created_at: 1000,
                updated_at: 1000,
            }
        );
        let detail = store.conversation(started.conversation.id).unwrap();
        assert_eq!(
            detail.messages,
            vec![
                StoredMessage {
                    id: started.user_message_id,
                    role: Role::User,
                    content: "Hola".into(),
                    reasoning: String::new(),
                    state: MessageState::Complete,
                    error: None,
                    finish_reason: None,
                    timings: None,
                },
                StoredMessage {
                    id: started.assistant_message_id,
                    role: Role::Assistant,
                    content: String::new(),
                    reasoning: String::new(),
                    state: MessageState::Streaming,
                    error: None,
                    finish_reason: None,
                    timings: None,
                },
            ]
        );
        assert_eq!(seqs(&store, started.conversation.id), vec![0, 1]);
    }

    #[test]
    fn fin_de_turno_guarda_resultado() {
        let (mut store, clock) = store_at(1000);
        let started = store
            .start_turn(new_turn(None, Some("qwen.gguf"), "Hola"))
            .unwrap();
        clock.set(2000);
        let outcome = TurnOutcome {
            content: "Buenas".into(),
            reasoning: String::new(),
            state: MessageState::Complete,
            error: None,
            finish_reason: Some("stop".into()),
            timings: Some(Timings {
                prompt_n: 412,
                cache_n: 0,
                predicted_n: 412,
                predicted_ms: 10842,
            }),
        };

        store
            .finish_turn(started.assistant_message_id, &outcome)
            .unwrap();

        let detail = store.conversation(started.conversation.id).unwrap();
        assert_eq!(
            detail.messages[1],
            StoredMessage {
                id: started.assistant_message_id,
                role: Role::Assistant,
                content: "Buenas".into(),
                reasoning: String::new(),
                state: MessageState::Complete,
                error: None,
                finish_reason: Some("stop".into()),
                timings: outcome.timings,
            }
        );
        assert_eq!(detail.summary.updated_at, 2000);
    }

    #[test]
    fn turno_siguiente_continua_seq() {
        let (mut store, _) = store_at(1000);
        let first = full_turn(&mut store, None, "Primero");
        let id = first.conversation.id;
        full_turn(&mut store, Some(id), "Segundo");

        let third = store
            .start_turn(new_turn(Some(id), Some("qwen.gguf"), "Tercero"))
            .unwrap();

        assert_eq!(seqs(&store, id), vec![0, 1, 2, 3, 4, 5]);
        assert_eq!(third.conversation.title, "Primero");
    }

    #[test]
    fn inicio_de_turno_actualiza_modelo() {
        let (mut store, _) = store_at(1000);
        let first = store
            .start_turn(new_turn(None, Some("viejo.gguf"), "Hola"))
            .unwrap();

        let second = store
            .start_turn(new_turn(
                Some(first.conversation.id),
                Some("nuevo.gguf"),
                "Otra",
            ))
            .unwrap();

        assert_eq!(second.conversation.model_file, Some("nuevo.gguf".into()));
    }

    #[test]
    fn inicio_de_turno_vacio_es_invalido() {
        let (mut store, _) = store_at(1000);

        let result = store.start_turn(new_turn(None, None, "  \n"));

        assert_eq!(result, Err(HistoryError::InvalidTurn));
        assert_eq!(store.list(), Ok(vec![]));
    }

    #[test]
    fn inicio_de_turno_en_conversacion_inexistente() {
        let (mut store, _) = store_at(1000);

        let result = store.start_turn(new_turn(Some(99), None, "Hola"));

        assert_eq!(result, Err(HistoryError::NotFound));
        assert_eq!(count_messages(&store), 0);
        assert_eq!(store.list(), Ok(vec![]));
    }

    #[test]
    fn inicio_de_turno_es_atomico() {
        let (mut store, _) = store_at(1000);
        store
            .conn
            .execute_batch(
                "CREATE TRIGGER fail_assistant BEFORE INSERT ON messages \
                 WHEN NEW.role='assistant' BEGIN SELECT RAISE(ABORT,'x'); END;",
            )
            .unwrap();

        let result = store.start_turn(new_turn(None, None, "Hola"));

        assert!(matches!(result, Err(HistoryError::Sqlite(_))));
        assert_eq!(store.list(), Ok(vec![]));
        assert_eq!(count_messages(&store), 0);
    }

    #[test]
    fn fin_de_turno_rechaza_streaming() {
        let (mut store, _) = store_at(1000);
        let started = store.start_turn(new_turn(None, None, "Hola")).unwrap();
        let outcome = TurnOutcome {
            state: MessageState::Streaming,
            ..complete("x")
        };

        let result = store.finish_turn(started.assistant_message_id, &outcome);

        assert_eq!(result, Err(HistoryError::InvalidTurn));
        let detail = store.conversation(started.conversation.id).unwrap();
        assert_eq!(detail.messages[1].state, MessageState::Streaming);
    }

    #[test]
    fn fin_de_turno_dos_veces_es_invalido() {
        let (mut store, _) = store_at(1000);
        let started = store.start_turn(new_turn(None, None, "Hola")).unwrap();
        store
            .finish_turn(started.assistant_message_id, &complete("primera"))
            .unwrap();

        let result = store.finish_turn(started.assistant_message_id, &complete("segunda"));

        assert_eq!(result, Err(HistoryError::InvalidTurn));
        let detail = store.conversation(started.conversation.id).unwrap();
        assert_eq!(detail.messages[1].content, "primera");
    }

    #[test]
    fn fin_de_turno_sobre_user_es_invalido() {
        let (mut store, _) = store_at(1000);
        let started = store.start_turn(new_turn(None, None, "Hola")).unwrap();

        let result = store.finish_turn(started.user_message_id, &complete("x"));

        assert_eq!(result, Err(HistoryError::InvalidTurn));
    }

    #[test]
    fn fin_de_turno_inexistente_es_not_found() {
        let (mut store, _) = store_at(1000);

        let result = store.finish_turn(999, &complete("x"));

        assert_eq!(result, Err(HistoryError::NotFound));
    }

    #[test]
    fn fin_de_turno_predicted_ms_desbordado() {
        let (mut store, _) = store_at(1000);
        let started = store.start_turn(new_turn(None, None, "Hola")).unwrap();
        let outcome = TurnOutcome {
            timings: Some(Timings {
                prompt_n: 1,
                cache_n: 0,
                predicted_n: 1,
                predicted_ms: u64::MAX,
            }),
            ..complete("x")
        };

        let result = store.finish_turn(started.assistant_message_id, &outcome);

        assert_eq!(result, Err(HistoryError::InvalidTurn));
        let detail = store.conversation(started.conversation.id).unwrap();
        assert_eq!(detail.messages[1].state, MessageState::Streaming);
    }

    #[test]
    fn lectura_de_timings_fuera_de_rango_es_none() {
        let (mut store, _) = store_at(1000);
        let started = store.start_turn(new_turn(None, None, "Hola")).unwrap();
        let outcome = TurnOutcome {
            timings: Some(Timings {
                prompt_n: 1,
                cache_n: 0,
                predicted_n: 1,
                predicted_ms: 5,
            }),
            ..complete("x")
        };
        store
            .finish_turn(started.assistant_message_id, &outcome)
            .unwrap();
        store
            .conn
            .execute(
                "UPDATE messages SET prompt_n = -1 WHERE role = 'assistant'",
                [],
            )
            .unwrap();

        let detail = store.conversation(started.conversation.id).unwrap();

        assert_eq!(detail.messages[1].timings, None);
    }

    #[test]
    fn lectura_de_timings_con_columna_nula_es_none() {
        let (mut store, _) = store_at(1000);
        let started = store.start_turn(new_turn(None, None, "Hola")).unwrap();
        store
            .finish_turn(
                started.assistant_message_id,
                &TurnOutcome {
                    timings: Some(Timings {
                        prompt_n: 1,
                        cache_n: 0,
                        predicted_n: 1,
                        predicted_ms: 5,
                    }),
                    ..complete("x")
                },
            )
            .unwrap();
        store
            .conn
            .execute(
                "UPDATE messages SET cache_n = NULL WHERE role = 'assistant'",
                [],
            )
            .unwrap();

        let detail = store.conversation(started.conversation.id).unwrap();

        assert_eq!(detail.messages[1].timings, None);
    }

    #[test]
    fn lista_ordenada_por_actividad() {
        let (mut store, clock) = store_at(1000);
        let a = full_turn(&mut store, None, "A");
        clock.set(3000);
        let b = full_turn(&mut store, None, "B");
        clock.set(2000);
        let c = full_turn(&mut store, None, "C");

        let ids: Vec<i64> = store.list().unwrap().iter().map(|s| s.id).collect();

        assert_eq!(
            ids,
            vec![b.conversation.id, c.conversation.id, a.conversation.id]
        );
    }

    #[test]
    fn lista_desempata_por_id() {
        let (mut store, _) = store_at(5000);
        let first = full_turn(&mut store, None, "A");
        let second = full_turn(&mut store, None, "B");

        let ids: Vec<i64> = store.list().unwrap().iter().map(|s| s.id).collect();

        assert_eq!(ids, vec![second.conversation.id, first.conversation.id]);
    }

    #[test]
    fn lista_vacia() {
        let (store, _) = store_at(1000);

        assert_eq!(store.list(), Ok(vec![]));
    }

    #[test]
    fn renombrar_recorta_y_no_reordena() {
        let (mut store, clock) = store_at(1000);
        let started = full_turn(&mut store, None, "Hola");
        clock.set(9000);

        let summary = store.rename(started.conversation.id, "  Nuevo  ").unwrap();

        assert_eq!(
            summary,
            ConversationSummary {
                title: "Nuevo".into(),
                ..store.list().unwrap().remove(0)
            }
        );
        assert_eq!(summary.updated_at, 1000);
    }

    #[test]
    fn renombrar_rechaza_titulo_invalido() {
        let (mut store, _) = store_at(1000);
        let id = full_turn(&mut store, None, "Hola").conversation.id;

        for invalid in ["", "   ", &"x".repeat(121)] {
            assert_eq!(store.rename(id, invalid), Err(HistoryError::InvalidTitle));
        }

        assert_eq!(store.list().unwrap()[0].title, "Hola");
    }

    #[test]
    fn renombrar_inexistente_es_not_found() {
        let (mut store, _) = store_at(1000);

        assert_eq!(store.rename(99, "x"), Err(HistoryError::NotFound));
    }

    #[test]
    fn borrar_elimina_en_cascada() {
        let (mut store, _) = store_at(1000);
        let id = full_turn(&mut store, None, "Uno").conversation.id;
        full_turn(&mut store, Some(id), "Dos");

        store.delete(id).unwrap();

        assert_eq!(store.list(), Ok(vec![]));
        assert_eq!(count_messages(&store), 0);
    }

    #[test]
    fn borrar_inexistente_es_not_found() {
        let (mut store, _) = store_at(1000);

        assert_eq!(store.delete(99), Err(HistoryError::NotFound));
    }

    #[test]
    fn borrar_no_toca_otras() {
        let (mut store, _) = store_at(1000);
        let kept = full_turn(&mut store, None, "Queda").conversation.id;
        let removed = full_turn(&mut store, None, "Se va").conversation.id;
        let before = store.conversation(kept).unwrap();

        store.delete(removed).unwrap();

        assert_eq!(store.conversation(kept).unwrap(), before);
    }

    #[test]
    fn descartar_turno_borra_el_par() {
        let (mut store, _) = store_at(1000);
        let id = full_turn(&mut store, None, "Uno").conversation.id;
        let failed = store.start_turn(new_turn(Some(id), None, "Dos")).unwrap();
        store
            .finish_turn(
                failed.assistant_message_id,
                &TurnOutcome {
                    state: MessageState::Error,
                    error: Some("fallo".into()),
                    ..complete("")
                },
            )
            .unwrap();

        store.discard_turn(failed.assistant_message_id).unwrap();

        assert_eq!(seqs(&store, id), vec![0, 1]);
        store.start_turn(new_turn(Some(id), None, "Nuevo")).unwrap();
        assert_eq!(seqs(&store, id), vec![0, 1, 2, 3]);
    }

    #[test]
    fn descartar_turno_no_final_es_invalido() {
        let (mut store, _) = store_at(1000);
        let first = full_turn(&mut store, None, "Uno");
        let id = first.conversation.id;
        full_turn(&mut store, Some(id), "Dos");

        let result = store.discard_turn(first.assistant_message_id);

        assert_eq!(result, Err(HistoryError::InvalidTurn));
        assert_eq!(seqs(&store, id).len(), 4);
    }

    #[test]
    fn descartar_sobre_user_es_invalido() {
        let (mut store, _) = store_at(1000);
        let started = full_turn(&mut store, None, "Uno");

        let result = store.discard_turn(started.user_message_id);

        assert_eq!(result, Err(HistoryError::InvalidTurn));
        assert_eq!(count_messages(&store), 2);
    }

    #[test]
    fn descartar_inexistente_es_not_found() {
        let (mut store, _) = store_at(1000);

        assert_eq!(store.discard_turn(99), Err(HistoryError::NotFound));
    }

    #[test]
    fn descartar_unico_turno_conserva_conversacion() {
        let (mut store, _) = store_at(1000);
        let started = full_turn(&mut store, None, "Uno");

        store.discard_turn(started.assistant_message_id).unwrap();

        let list = store.list().unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(store.conversation(list[0].id).unwrap().messages, vec![]);
    }

    #[test]
    fn conversacion_inexistente_es_not_found() {
        let (store, _) = store_at(1000);

        assert_eq!(store.conversation(99), Err(HistoryError::NotFound));
    }

    #[test]
    fn mensajes_de_un_mib_se_conservan() {
        let (mut store, _) = store_at(1000);
        let mib = 1_048_576;
        let unit = "ñ🦙a";
        let padding = "a".repeat(mib % unit.len());
        let user = format!("{}{padding}", unit.repeat(mib / unit.len()));
        let assistant = user.clone();
        assert_eq!(user.len(), mib);
        let started = store.start_turn(new_turn(None, None, &user)).unwrap();

        store
            .finish_turn(started.assistant_message_id, &complete(&assistant))
            .unwrap();

        let detail = store.conversation(started.conversation.id).unwrap();
        assert_eq!(detail.messages[0].content, user);
        assert_eq!(detail.messages[1].content, assistant);
        assert!(detail.summary.title.chars().count() <= 61);
    }

    #[test]
    fn conversacion_de_mil_mensajes_en_orden() {
        let (mut store, _) = store_at(1000);
        let mut id = None;
        for i in 0..500 {
            let started = store
                .start_turn(new_turn(id, None, &format!("u{i}")))
                .unwrap();
            store
                .finish_turn(started.assistant_message_id, &complete(&format!("a{i}")))
                .unwrap();
            id = Some(started.conversation.id);
        }

        let messages = store.conversation(id.unwrap()).unwrap().messages;

        let expected: Vec<(Role, String)> = (0..500)
            .flat_map(|i| {
                [
                    (Role::User, format!("u{i}")),
                    (Role::Assistant, format!("a{i}")),
                ]
            })
            .collect();
        let actual: Vec<(Role, String)> =
            messages.into_iter().map(|m| (m.role, m.content)).collect();
        assert_eq!(actual, expected);
    }
}
