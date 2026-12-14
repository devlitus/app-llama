use serde::{Deserialize, Serialize};

use super::HistoryError;
use crate::chat::{Role, Timings};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MessageState {
    Complete,
    Streaming,
    Stopped,
    Interrupted,
    Error,
}

impl MessageState {
    pub fn as_sql(self) -> &'static str {
        match self {
            Self::Complete => "complete",
            Self::Streaming => "streaming",
            Self::Stopped => "stopped",
            Self::Interrupted => "interrupted",
            Self::Error => "error",
        }
    }

    pub fn from_sql(value: &str) -> Result<Self, HistoryError> {
        match value {
            "complete" => Ok(Self::Complete),
            "streaming" => Ok(Self::Streaming),
            "stopped" => Ok(Self::Stopped),
            "interrupted" => Ok(Self::Interrupted),
            "error" => Ok(Self::Error),
            other => Err(HistoryError::Sqlite(format!(
                "estado de mensaje desconocido: {other}"
            ))),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewTurn {
    pub conversation_id: Option<i64>,
    pub model_file: Option<String>,
    pub user_content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ConversationSummary {
    pub id: i64,
    pub title: String,
    pub model_file: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TurnStarted {
    pub conversation: ConversationSummary,
    pub user_message_id: i64,
    pub assistant_message_id: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct TurnOutcome {
    pub content: String,
    pub reasoning: String,
    pub state: MessageState,
    pub error: Option<String>,
    pub finish_reason: Option<String>,
    pub timings: Option<Timings>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StoredMessage {
    pub id: i64,
    pub role: Role,
    pub content: String,
    pub reasoning: String,
    pub state: MessageState,
    pub error: Option<String>,
    pub finish_reason: Option<String>,
    pub timings: Option<Timings>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ConversationDetail {
    #[serde(flatten)]
    pub summary: ConversationSummary,
    pub messages: Vec<StoredMessage>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn summary() -> ConversationSummary {
        ConversationSummary {
            id: 7,
            title: "Hola".into(),
            model_file: Some("qwen.gguf".into()),
            created_at: 1000,
            updated_at: 2000,
        }
    }

    #[test]
    fn json_resumen_para_la_ui() {
        let value = serde_json::to_value(summary()).unwrap();

        assert_eq!(
            value,
            json!({"id":7,"title":"Hola","model_file":"qwen.gguf","created_at":1000,"updated_at":2000})
        );
    }

    #[test]
    fn json_detalle_para_la_ui() {
        let detail = ConversationDetail {
            summary: summary(),
            messages: vec![StoredMessage {
                id: 2,
                role: Role::Assistant,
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
            }],
        };

        let value = serde_json::to_value(detail).unwrap();

        assert_eq!(
            value,
            json!({
                "id":7,"title":"Hola","model_file":"qwen.gguf","created_at":1000,"updated_at":2000,
                "messages":[{
                    "id":2,"role":"assistant","content":"Buenas","reasoning":"",
                    "state":"complete","error":null,"finish_reason":"stop",
                    "timings":{"prompt_n":412,"cache_n":0,"predicted_n":412,"predicted_ms":10842}
                }]
            })
        );
        assert!(value.get("system_prompt").is_none());
    }

    #[test]
    fn json_turno_iniciado_para_la_ui() {
        let started = TurnStarted {
            conversation: summary(),
            user_message_id: 1,
            assistant_message_id: 2,
        };

        let value = serde_json::to_value(started).unwrap();

        assert_eq!(
            value,
            json!({
                "conversation":{"id":7,"title":"Hola","model_file":"qwen.gguf","created_at":1000,"updated_at":2000},
                "user_message_id":1,"assistant_message_id":2
            })
        );
    }

    #[test]
    fn json_resultado_de_turno_desde_la_ui() {
        let stopped = json!({"content":"Ho","reasoning":"","state":"stopped","error":null,"finish_reason":null,"timings":null});
        let paused = json!({"content":"Ho","reasoning":"","state":"paused","error":null,"finish_reason":null,"timings":null});

        let outcome: TurnOutcome = serde_json::from_value(stopped).unwrap();

        assert_eq!(
            outcome,
            TurnOutcome {
                content: "Ho".into(),
                reasoning: String::new(),
                state: MessageState::Stopped,
                error: None,
                finish_reason: None,
                timings: None,
            }
        );
        assert!(serde_json::from_value::<TurnOutcome>(paused).is_err());
    }

    #[test]
    fn json_estado_de_mensaje_en_minusculas() {
        let cases = [
            (MessageState::Complete, "complete"),
            (MessageState::Streaming, "streaming"),
            (MessageState::Stopped, "stopped"),
            (MessageState::Interrupted, "interrupted"),
            (MessageState::Error, "error"),
        ];

        for (state, text) in cases {
            assert_eq!(serde_json::to_value(state).unwrap(), json!(text));
            assert_eq!(state.as_sql(), text);
            assert_eq!(MessageState::from_sql(text), Ok(state));
        }
        assert!(MessageState::from_sql("paused").is_err());
    }
}
