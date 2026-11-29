//! Petición y decodificación de los trozos de `/v1/chat/completions`.

use serde::{Deserialize, Serialize};

use super::{ChatError, ChatMessage, Role, Sampling};

const DONE_MARKER: &str = "[DONE]";

/// Struct tipado y no `Value`: así `f32` sale como `0.3` y no como `0.30000001…`.
#[derive(Debug, Serialize)]
pub struct ChatRequest<'a> {
    messages: Vec<MessageRef<'a>>,
    stream: bool,
    temperature: f32,
    top_p: f32,
}

#[derive(Debug, Serialize)]
struct MessageRef<'a> {
    role: Role,
    content: &'a str,
}

pub fn build_request<'a>(
    system_prompt: Option<&'a str>,
    history: &'a [ChatMessage],
    sampling: Sampling,
) -> ChatRequest<'a> {
    let system = system_prompt
        .filter(|prompt| !prompt.trim().is_empty())
        .map(|content| MessageRef {
            role: Role::System,
            content,
        });
    let turns = history.iter().map(|message| MessageRef {
        role: message.role,
        content: &message.content,
    });
    ChatRequest {
        messages: system.into_iter().chain(turns).collect(),
        stream: true,
        temperature: sampling.temperature,
        top_p: sampling.top_p,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamItem {
    Delta(String),
    Reasoning(String),
    Finish(Option<String>),
    Done,
    Ignore,
}

#[derive(Deserialize)]
struct Chunk {
    #[serde(default)]
    error: Option<ErrorBody>,
    #[serde(default)]
    choices: Vec<Choice>,
}

#[derive(Deserialize)]
struct ErrorBody {
    #[serde(default)]
    message: String,
}

#[derive(Deserialize)]
struct Choice {
    #[serde(default)]
    delta: Delta,
    #[serde(default)]
    finish_reason: Option<String>,
}

#[derive(Deserialize, Default)]
struct Delta {
    #[serde(default)]
    content: Option<String>,
    #[serde(default)]
    reasoning_content: Option<String>,
}

pub fn decode_data(data: &str) -> Result<Vec<StreamItem>, ChatError> {
    if data.trim() == DONE_MARKER {
        return Ok(vec![StreamItem::Done]);
    }
    let chunk: Chunk =
        serde_json::from_str(data).map_err(|error| ChatError::Protocol(error.to_string()))?;
    if let Some(error) = chunk.error {
        return Err(ChatError::Server(error.message));
    }
    let mut items: Vec<StreamItem> = chunk
        .choices
        .into_iter()
        .take(1)
        .flat_map(choice_items)
        .collect();
    if items.is_empty() {
        items.push(StreamItem::Ignore);
    }
    Ok(items)
}

fn choice_items(choice: Choice) -> Vec<StreamItem> {
    let reasoning = non_empty(choice.delta.reasoning_content).map(StreamItem::Reasoning);
    let content = non_empty(choice.delta.content).map(StreamItem::Delta);
    let finish = choice
        .finish_reason
        .map(|reason| StreamItem::Finish(Some(reason)));
    [reasoning, content, finish].into_iter().flatten().collect()
}

fn non_empty(text: Option<String>) -> Option<String> {
    text.filter(|text| !text.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::{ChatError, ChatMessage, Role, Sampling};
    use serde_json::json;

    const SAMPLING: Sampling = Sampling {
        temperature: 0.3,
        top_p: 0.8,
    };

    fn message(role: Role, content: &str) -> ChatMessage {
        ChatMessage {
            role,
            content: content.into(),
        }
    }

    fn body(system: Option<&str>, history: &[ChatMessage]) -> serde_json::Value {
        let request = build_request(system, history, SAMPLING);
        serde_json::from_str(&serde_json::to_string(&request).unwrap()).unwrap()
    }

    #[test]
    fn cuerpo_incluye_muestreo_del_perfil() {
        let history = [message(Role::User, "Hola")];
        assert_eq!(
            body(None, &history),
            json!({"messages":[{"role":"user","content":"Hola"}],"stream":true,"temperature":0.3,"top_p":0.8})
        );
        let text = serde_json::to_string(&build_request(None, &history, SAMPLING)).unwrap();
        assert!(text.contains("\"temperature\":0.3"));
        assert!(text.contains("\"top_p\":0.8"));
    }

    #[test]
    fn cuerpo_pone_prompt_de_sistema_primero() {
        let history = [
            message(Role::User, "a"),
            message(Role::Assistant, "b"),
            message(Role::User, "c"),
        ];
        let value = body(Some("Responde en catalán"), &history);
        let messages = value["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 4);
        assert_eq!(
            messages[0],
            json!({"role":"system","content":"Responde en catalán"})
        );
        assert_eq!(messages[3], json!({"role":"user","content":"c"}));
    }

    #[test]
    fn cuerpo_omite_prompt_de_sistema_en_blanco() {
        let history = [message(Role::User, "a")];
        for system in [Some("  \n"), None] {
            let value = body(system, &history);
            assert_eq!(value["messages"], json!([{"role":"user","content":"a"}]));
        }
    }

    #[test]
    fn cuerpo_sin_campo_model() {
        assert!(body(Some("s"), &[]).get("model").is_none());
    }

    fn decode(data: &str) -> Vec<StreamItem> {
        decode_data(data).unwrap()
    }

    #[test]
    fn decodifica_marca_done() {
        assert_eq!(decode("[DONE]"), vec![StreamItem::Done]);
    }

    #[test]
    fn decodifica_delta_de_contenido() {
        assert_eq!(
            decode(r#"{"choices":[{"delta":{"content":"Ho"}}]}"#),
            vec![StreamItem::Delta("Ho".into())]
        );
    }

    #[test]
    fn ignora_delta_solo_con_rol() {
        assert_eq!(
            decode(r#"{"choices":[{"delta":{"role":"assistant"}}]}"#),
            vec![StreamItem::Ignore]
        );
    }

    #[test]
    fn decodifica_reasoning_content() {
        assert_eq!(
            decode(r#"{"choices":[{"delta":{"reasoning_content":"pienso"}}]}"#),
            vec![StreamItem::Reasoning("pienso".into())]
        );
    }

    #[test]
    fn decodifica_finish_reason_con_timings() {
        assert_eq!(
            decode(r#"{"choices":[{"delta":{},"finish_reason":"stop"}],"timings":{}}"#),
            vec![StreamItem::Finish(Some("stop".into()))]
        );
    }

    #[test]
    fn decodifica_contenido_y_finish_en_el_mismo_trozo() {
        assert_eq!(
            decode(r#"{"choices":[{"delta":{"content":"a"},"finish_reason":"length"}]}"#),
            vec![
                StreamItem::Delta("a".into()),
                StreamItem::Finish(Some("length".into()))
            ]
        );
    }

    #[test]
    fn ignora_choices_vacio() {
        assert_eq!(
            decode(r#"{"choices":[],"usage":{}}"#),
            vec![StreamItem::Ignore]
        );
    }

    #[test]
    fn ignora_contenido_nulo_o_vacio() {
        assert_eq!(
            decode(r#"{"choices":[{"delta":{"content":null},"finish_reason":null}]}"#),
            vec![StreamItem::Ignore]
        );
        assert_eq!(
            decode(r#"{"choices":[{"delta":{"content":""}}]}"#),
            vec![StreamItem::Ignore]
        );
    }

    #[test]
    fn objeto_error_en_stream_es_error_de_servidor() {
        let result = decode_data(r#"{"error":{"code":500,"message":"X","type":"server_error"}}"#);
        assert_eq!(result, Err(ChatError::Server("X".into())));
    }

    #[test]
    fn json_invalido_es_error_de_protocolo() {
        assert!(matches!(
            decode_data("{no json"),
            Err(ChatError::Protocol(_))
        ));
    }
}
