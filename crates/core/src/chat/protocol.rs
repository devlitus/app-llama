//! Petición y decodificación de los trozos de `/v1/chat/completions`.

use serde::{Deserialize, Serialize};

use super::{ChatError, ChatMessage, Role, Sampling, SamplingOverride, Timings};

const DONE_MARKER: &str = "[DONE]";
const MAX_TEMPERATURE: f32 = 2.0;

/// Struct tipado y no `Value`: así `f32` sale como `0.3` y no como `0.30000001…`.
#[derive(Debug, Serialize)]
pub struct ChatRequest<'a> {
    messages: Vec<MessageRef<'a>>,
    stream: bool,
    temperature: f32,
    top_p: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_tokens: Option<u32>,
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
        max_tokens: sampling.max_tokens,
    }
}

pub fn validate_override(overriding: &SamplingOverride) -> Result<(), ChatError> {
    let temperature_ok = overriding
        .temperature
        .is_none_or(|value| (0.0..=MAX_TEMPERATURE).contains(&value));
    let max_tokens_ok = overriding.max_tokens.is_none_or(|value| value >= 1);
    if temperature_ok && max_tokens_ok {
        Ok(())
    } else {
        Err(ChatError::InvalidSampling)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamItem {
    Delta(String),
    Reasoning(String),
    Finish(Option<String>),
    Timings(Timings),
    Done,
    Ignore,
}

#[derive(Deserialize)]
struct Chunk {
    #[serde(default)]
    error: Option<ErrorBody>,
    #[serde(default)]
    choices: Vec<Choice>,
    #[serde(default)]
    timings: Option<serde_json::Value>,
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
    let timings = chunk
        .timings
        .as_ref()
        .and_then(parse_timings)
        .map(StreamItem::Timings);
    items.extend(timings);
    if items.is_empty() {
        items.push(StreamItem::Ignore);
    }
    Ok(items)
}

/// Tolerante a propósito: un `timings` raro se descarta sin romper la respuesta.
fn parse_timings(value: &serde_json::Value) -> Option<Timings> {
    let count = |key: &str| u32::try_from(value.get(key)?.as_u64()?).ok();
    let cache_n = match value.get("cache_n") {
        Some(_) => count("cache_n")?,
        None => 0,
    };
    Some(Timings {
        prompt_n: count("prompt_n")?,
        cache_n,
        predicted_n: count("predicted_n")?,
        predicted_ms: rounded_millis(value.get("predicted_ms")?)?,
    })
}

fn rounded_millis(value: &serde_json::Value) -> Option<u64> {
    let millis = value.as_f64().filter(|ms| ms.is_finite() && *ms >= 0.0)?;
    Some(millis.round() as u64)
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
    use crate::chat::{ChatError, ChatMessage, Role, Sampling, SamplingOverride};
    use serde_json::json;

    const SAMPLING: Sampling = Sampling {
        temperature: 0.3,
        top_p: 0.8,
        max_tokens: None,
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
    fn cuerpo_incluye_max_tokens_si_hay() {
        let history = [message(Role::User, "Hola")];
        let sampling = Sampling {
            temperature: 0.7,
            top_p: 0.8,
            max_tokens: Some(1024),
        };
        let request = build_request(None, &history, sampling);
        let value: serde_json::Value =
            serde_json::from_str(&serde_json::to_string(&request).unwrap()).unwrap();
        assert_eq!(
            value,
            json!({"messages":[{"role":"user","content":"Hola"}],"stream":true,"temperature":0.7,"top_p":0.8,"max_tokens":1024})
        );
        assert!(
            serde_json::to_string(&request)
                .unwrap()
                .contains("\"temperature\":0.7")
        );
    }

    #[test]
    fn temperatura_de_la_ui_sin_ruido() {
        let from_ui: SamplingOverride =
            serde_json::from_str(r#"{"temperature":0.7,"max_tokens":1024}"#).unwrap();
        let profile = crate::config::ModelProfile::default();
        let sampling = Sampling::from(&profile).with_override(&from_ui);
        let text = serde_json::to_string(&build_request(None, &[], sampling)).unwrap();
        assert!(text.contains("\"temperature\":0.7"));
        assert!(!text.contains("0.699"));
    }

    fn overriding(temperature: Option<f32>, max_tokens: Option<u32>) -> SamplingOverride {
        SamplingOverride {
            temperature,
            max_tokens,
        }
    }

    #[test]
    fn sobrescritura_valida() {
        let valid = [
            overriding(Some(0.0), None),
            overriding(Some(2.0), None),
            overriding(None, Some(1)),
            overriding(None, None),
        ];
        for sampling in valid {
            assert_eq!(validate_override(&sampling), Ok(()), "{sampling:?}");
        }
    }

    #[test]
    fn sobrescritura_invalida() {
        let invalid = [
            overriding(Some(-0.1), None),
            overriding(Some(2.1), None),
            overriding(Some(f32::NAN), None),
            overriding(Some(f32::INFINITY), None),
            overriding(None, Some(0)),
        ];
        for sampling in invalid {
            assert_eq!(
                validate_override(&sampling),
                Err(ChatError::InvalidSampling),
                "{sampling:?}"
            );
        }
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

    const FINAL_CHUNK: &str = r#"{"choices":[{"delta":{},"finish_reason":"stop"}],"timings":{"prompt_n":1000,"cache_n":200,"prompt_ms":55.5,"predicted_n":412,"predicted_ms":10842.3,"predicted_per_second":38.0}}"#;

    fn timings(prompt_n: u32, cache_n: u32, predicted_n: u32, predicted_ms: u64) -> StreamItem {
        StreamItem::Timings(Timings {
            prompt_n,
            cache_n,
            predicted_n,
            predicted_ms,
        })
    }

    #[test]
    fn decodifica_timings_del_trozo_final() {
        assert_eq!(
            decode(FINAL_CHUNK),
            vec![
                StreamItem::Finish(Some("stop".into())),
                timings(1000, 200, 412, 10842)
            ]
        );
    }

    #[test]
    fn decodifica_timings_en_trozo_sin_choices() {
        let data = r#"{"choices":[],"usage":{"completion_tokens":412},"timings":{"prompt_n":1,"predicted_n":2,"predicted_ms":3.6}}"#;
        assert_eq!(decode(data), vec![timings(1, 0, 2, 4)]);
    }

    #[test]
    fn timings_sin_cache_n_usa_cero() {
        let data = r#"{"timings":{"prompt_n":7,"predicted_n":2,"predicted_ms":3}}"#;
        assert_eq!(decode(data), vec![timings(7, 0, 2, 3)]);
    }

    #[test]
    fn timings_invalidos_se_ignoran() {
        let invalid = [
            r#"{}"#,
            r#"{"prompt_n":1,"predicted_n":-1,"predicted_ms":3}"#,
            r#"{"prompt_n":1,"predicted_n":"412","predicted_ms":3}"#,
            r#"{"prompt_n":1,"predicted_n":2,"predicted_ms":-5}"#,
            r#"{"prompt_n":4294967296,"predicted_n":2,"predicted_ms":3}"#,
        ];
        for timings in invalid {
            let data = format!(
                r#"{{"choices":[{{"delta":{{}},"finish_reason":"stop"}}],"timings":{timings}}}"#
            );
            assert_eq!(
                decode_data(&data),
                Ok(vec![StreamItem::Finish(Some("stop".into()))]),
                "{timings}"
            );
        }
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
