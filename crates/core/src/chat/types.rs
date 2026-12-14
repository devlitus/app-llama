//! Tipos del chat que cruzan la frontera con la UI.

use serde::{Deserialize, Serialize};

use crate::config::ModelProfile;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    System,
    User,
    Assistant,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: Role,
    pub content: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Sampling {
    pub temperature: f32,
    pub top_p: f32,
    pub max_tokens: Option<u32>,
}

impl From<&ModelProfile> for Sampling {
    fn from(profile: &ModelProfile) -> Self {
        Self {
            temperature: profile.temperature,
            top_p: profile.top_p,
            max_tokens: None,
        }
    }
}

/// Sobrescritura de sesión que llega del inspector; `None` conserva el valor del perfil.
#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize)]
pub struct SamplingOverride {
    #[serde(default)]
    pub temperature: Option<f32>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
}

impl Sampling {
    pub fn with_override(self, overriding: &SamplingOverride) -> Self {
        Self {
            temperature: overriding.temperature.unwrap_or(self.temperature),
            max_tokens: overriding.max_tokens.or(self.max_tokens),
            ..self
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum ChatErrorKind {
    NotReady,
    AlreadyGenerating,
    Connect,
    Http,
    Server,
    Interrupted,
    Protocol,
    InvalidSampling,
}

/// Métricas de la respuesta según llama-server; `predicted_ms` va redondeado para
/// que `ChatEvent` siga siendo `Eq`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Timings {
    pub prompt_n: u32,
    pub cache_n: u32,
    pub predicted_n: u32,
    pub predicted_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type")]
pub enum ChatEvent {
    Delta {
        content: String,
    },
    Reasoning {
        content: String,
    },
    Done {
        finish_reason: Option<String>,
        timings: Option<Timings>,
    },
    Cancelled,
    Error {
        kind: ChatErrorKind,
        message: String,
    },
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::ModelProfile;
    use serde_json::json;

    fn to_json<T: serde::Serialize>(value: &T) -> serde_json::Value {
        serde_json::from_str(&serde_json::to_string(value).unwrap()).unwrap()
    }

    #[test]
    fn muestreo_desde_el_perfil() {
        let profile = ModelProfile {
            temperature: 0.3,
            top_p: 0.8,
            ..Default::default()
        };
        assert_eq!(
            Sampling::from(&profile),
            Sampling {
                temperature: 0.3,
                top_p: 0.8,
                max_tokens: None
            }
        );
    }

    fn profile_03_08() -> ModelProfile {
        ModelProfile {
            temperature: 0.3,
            top_p: 0.8,
            ..Default::default()
        }
    }

    #[test]
    fn muestreo_con_sobrescritura() {
        let overridden = Sampling::from(&profile_03_08()).with_override(&SamplingOverride {
            temperature: Some(0.7),
            max_tokens: Some(512),
        });
        assert_eq!(
            overridden,
            Sampling {
                temperature: 0.7,
                top_p: 0.8,
                max_tokens: Some(512)
            }
        );
    }

    #[test]
    fn muestreo_sin_sobrescritura_es_el_del_perfil() {
        let sampling = Sampling::from(&profile_03_08()).with_override(&SamplingOverride::default());
        assert_eq!(
            sampling,
            Sampling {
                temperature: 0.3,
                top_p: 0.8,
                max_tokens: None
            }
        );
    }

    #[test]
    fn sobrescritura_vacia_desde_la_ui() {
        for text in ["{}", r#"{"temperature":null,"max_tokens":null}"#] {
            let parsed: SamplingOverride = serde_json::from_str(text).unwrap();
            assert_eq!(
                parsed,
                SamplingOverride {
                    temperature: None,
                    max_tokens: None
                }
            );
        }
    }

    #[test]
    fn json_chat_event_para_la_ui() {
        let cases = [
            (
                ChatEvent::Delta {
                    content: "a".into(),
                },
                json!({"type":"Delta","content":"a"}),
            ),
            (
                ChatEvent::Reasoning {
                    content: "r".into(),
                },
                json!({"type":"Reasoning","content":"r"}),
            ),
            (
                ChatEvent::Done {
                    finish_reason: Some("stop".into()),
                    timings: Some(Timings {
                        prompt_n: 1000,
                        cache_n: 200,
                        predicted_n: 412,
                        predicted_ms: 10842,
                    }),
                },
                json!({"type":"Done","finish_reason":"stop","timings":{"prompt_n":1000,"cache_n":200,"predicted_n":412,"predicted_ms":10842}}),
            ),
            (
                ChatEvent::Done {
                    finish_reason: Some("stop".into()),
                    timings: None,
                },
                json!({"type":"Done","finish_reason":"stop","timings":null}),
            ),
            (ChatEvent::Cancelled, json!({"type":"Cancelled"})),
            (
                ChatEvent::Error {
                    kind: ChatErrorKind::Interrupted,
                    message: "m".into(),
                },
                json!({"type":"Error","kind":"Interrupted","message":"m"}),
            ),
        ];
        for (event, expected) in cases {
            assert_eq!(to_json(&event), expected);
        }
    }

    #[test]
    fn json_chat_error_kind_para_la_ui() {
        let kinds = [
            (ChatErrorKind::NotReady, "NotReady"),
            (ChatErrorKind::AlreadyGenerating, "AlreadyGenerating"),
            (ChatErrorKind::Connect, "Connect"),
            (ChatErrorKind::Http, "Http"),
            (ChatErrorKind::Server, "Server"),
            (ChatErrorKind::Interrupted, "Interrupted"),
            (ChatErrorKind::Protocol, "Protocol"),
            (ChatErrorKind::InvalidSampling, "InvalidSampling"),
        ];
        for (kind, expected) in kinds {
            assert_eq!(to_json(&kind), json!(expected));
        }
    }

    #[test]
    fn json_chat_message_desde_la_ui() {
        let message: ChatMessage =
            serde_json::from_str(r#"{"role":"assistant","content":"x"}"#).unwrap();
        assert_eq!(
            message,
            ChatMessage {
                role: Role::Assistant,
                content: "x".into()
            }
        );
        assert!(serde_json::from_str::<ChatMessage>(r#"{"role":"Robot","content":"x"}"#).is_err());
    }
}
