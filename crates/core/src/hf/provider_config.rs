//! Lectura de los JSON que publica el proveedor: ajustes de generación y arquitectura.

use serde::Serialize;
use serde_json::{Map, Value};

const MAX_TEMPERATURE: f64 = 10.0;
const MAX_REPETITION_PENALTY: f64 = 10.0;
const EXPERT_COUNT_KEYS: [&str; 3] = ["num_local_experts", "num_experts", "n_routed_experts"];

fn parse_object(bytes: &[u8]) -> Option<Map<String, Value>> {
    match serde_json::from_slice(bytes).ok()? {
        Value::Object(object) => Some(object),
        _ => None,
    }
}

fn finite_in(object: &Map<String, Value>, key: &str, valid: impl Fn(f64) -> bool) -> Option<f64> {
    object
        .get(key)?
        .as_f64()
        .filter(|value| value.is_finite() && valid(*value))
}

/// Ajustes de muestreo recomendados por el proveedor; cada campo es opcional.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct GenerationDefaults {
    pub temperature: Option<f64>,
    pub top_p: Option<f64>,
    pub top_k: Option<u32>,
    pub min_p: Option<f64>,
    pub repetition_penalty: Option<f64>,
    pub max_new_tokens: Option<u64>,
    pub do_sample: Option<bool>,
}

impl GenerationDefaults {
    fn from_object(object: &Map<String, Value>) -> Self {
        Self {
            temperature: finite_in(object, "temperature", |v| {
                (0.0..=MAX_TEMPERATURE).contains(&v)
            }),
            top_p: finite_in(object, "top_p", is_probability),
            top_k: object
                .get("top_k")
                .and_then(Value::as_u64)
                .and_then(|value| u32::try_from(value).ok()),
            min_p: finite_in(object, "min_p", is_probability),
            repetition_penalty: finite_in(object, "repetition_penalty", |v| {
                v > 0.0 && v <= MAX_REPETITION_PENALTY
            }),
            max_new_tokens: object
                .get("max_new_tokens")
                .and_then(Value::as_u64)
                .filter(|value| *value > 0),
            do_sample: object.get("do_sample").and_then(Value::as_bool),
        }
    }
}

fn is_probability(value: f64) -> bool {
    (0.0..=1.0).contains(&value)
}

/// `None` si el JSON no es un objeto o ningún campo es válido. Un campo
/// inválido se descarta sin afectar a los demás; `top_k` y `max_new_tokens`
/// exigen entero, así que `20.0` se descarta.
pub fn parse_generation_config(bytes: &[u8]) -> Option<GenerationDefaults> {
    let defaults = GenerationDefaults::from_object(&parse_object(bytes)?);
    (defaults != GenerationDefaults::default()).then_some(defaults)
}

/// Arquitectura declarada en el `config.json` del proveedor.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct ArchitectureInfo {
    pub architectures: Vec<String>,
    pub model_type: Option<String>,
    pub num_hidden_layers: Option<u64>,
    pub hidden_size: Option<u64>,
    pub num_attention_heads: Option<u64>,
    pub num_key_value_heads: Option<u64>,
    pub num_experts: Option<u64>,
    pub max_position_embeddings: Option<u64>,
    pub vocab_size: Option<u64>,
}

/// Busca cada campo en el primer nivel y, si falta, en `text_config`
/// (modelos multimodales).
struct ConfigLookup<'a> {
    top: &'a Map<String, Value>,
    text: Option<&'a Map<String, Value>>,
}

impl<'a> ConfigLookup<'a> {
    fn get(&self, key: &str) -> Option<&'a Value> {
        self.top
            .get(key)
            .or_else(|| self.text.and_then(|text| text.get(key)))
    }

    fn number(&self, key: &str) -> Option<u64> {
        self.get(key)?.as_u64()
    }

    fn text(&self, key: &str) -> Option<String> {
        self.get(key)?.as_str().map(str::to_owned)
    }

    fn architectures(&self) -> Vec<String> {
        self.get("architectures")
            .and_then(Value::as_array)
            .map(|names| {
                names
                    .iter()
                    .filter_map(|name| name.as_str().map(str::to_owned))
                    .collect()
            })
            .unwrap_or_default()
    }

    fn expert_count(&self) -> Option<u64> {
        EXPERT_COUNT_KEYS.iter().find_map(|key| self.number(key))
    }
}

/// `None` si el JSON no es un objeto o ningún campo es válido; un campo
/// ausente o de otro tipo queda sin valor.
pub fn parse_model_config(bytes: &[u8]) -> Option<ArchitectureInfo> {
    let top = parse_object(bytes)?;
    let lookup = ConfigLookup {
        text: top.get("text_config").and_then(Value::as_object),
        top: &top,
    };
    let info = ArchitectureInfo {
        architectures: lookup.architectures(),
        model_type: lookup.text("model_type"),
        num_hidden_layers: lookup.number("num_hidden_layers"),
        hidden_size: lookup.number("hidden_size"),
        num_attention_heads: lookup.number("num_attention_heads"),
        num_key_value_heads: lookup.number("num_key_value_heads"),
        num_experts: lookup.expert_count(),
        max_position_embeddings: lookup.number("max_position_embeddings"),
        vocab_size: lookup.number("vocab_size"),
    };
    (info != ArchitectureInfo::default()).then_some(info)
}

#[cfg(test)]
mod tests {
    use super::*;

    const GENERATION: &[u8] = include_bytes!("../../fixtures/hf/generation_config.json");
    const MULTIMODAL: &[u8] = include_bytes!("../../fixtures/hf/config_multimodal.json");

    fn generation(json: &str) -> Option<GenerationDefaults> {
        parse_generation_config(json.as_bytes())
    }

    #[test]
    fn generation_config_qwen() {
        let defaults = parse_generation_config(GENERATION).unwrap();
        assert_eq!(
            defaults,
            GenerationDefaults {
                temperature: Some(1.0),
                top_p: Some(0.95),
                top_k: Some(20),
                do_sample: Some(true),
                ..GenerationDefaults::default()
            }
        );
    }

    #[test]
    fn generation_config_completo() {
        let defaults = generation(
            r#"{"temperature":0.6,"top_p":0.9,"top_k":40,"min_p":0.05,
                "repetition_penalty":1.05,"max_new_tokens":32768,"do_sample":false}"#,
        )
        .unwrap();
        assert_eq!(
            defaults,
            GenerationDefaults {
                temperature: Some(0.6),
                top_p: Some(0.9),
                top_k: Some(40),
                min_p: Some(0.05),
                repetition_penalty: Some(1.05),
                max_new_tokens: Some(32768),
                do_sample: Some(false),
            }
        );
    }

    #[test]
    fn generation_config_campo_fuera_de_rango() {
        let defaults = generation(r#"{"top_p":1.5,"temperature":0.7}"#).unwrap();
        assert_eq!(defaults.top_p, None);
        assert_eq!(defaults.temperature, Some(0.7));
    }

    #[test]
    fn generation_config_limites_de_rango() {
        let defaults = generation(
            r#"{"temperature":10.1,"min_p":-0.1,"repetition_penalty":0,"max_new_tokens":0,"top_p":1}"#,
        )
        .unwrap();
        assert_eq!(
            defaults,
            GenerationDefaults {
                top_p: Some(1.0),
                ..GenerationDefaults::default()
            }
        );
        let defaults = generation(r#"{"repetition_penalty":10,"temperature":0}"#).unwrap();
        assert_eq!(defaults.repetition_penalty, Some(10.0));
        assert_eq!(defaults.temperature, Some(0.0));
    }

    #[test]
    fn generation_config_tipo_erroneo() {
        let defaults = generation(r#"{"top_k":"20","temperature":0.5}"#).unwrap();
        assert_eq!(defaults.top_k, None);
        assert_eq!(defaults.temperature, Some(0.5));
        assert_eq!(generation(r#"{"do_sample":"true"}"#), None);
    }

    #[test]
    fn generation_config_top_k_negativo() {
        assert_eq!(generation(r#"{"top_k":-1}"#), None);
    }

    #[test]
    fn generation_config_top_k_y_max_tokens_decimales_se_ignoran() {
        assert_eq!(generation(r#"{"top_k":20.0}"#), None);
        assert_eq!(generation(r#"{"max_new_tokens":512.0}"#), None);
        assert_eq!(generation(r#"{"top_k":20.5}"#), None);
    }

    #[test]
    fn generation_config_top_k_fuera_de_u32_se_ignora() {
        assert_eq!(generation(r#"{"top_k":99999999999}"#), None);
    }

    #[test]
    fn generation_config_sin_campos() {
        assert_eq!(generation(r#"{"bos_token_id":1}"#), None);
    }

    #[test]
    fn generation_config_no_objeto() {
        assert_eq!(generation("[1,2]"), None);
        assert_eq!(generation(r#""x""#), None);
        assert_eq!(parse_generation_config(&[0xff, 0xfe, 0x00]), None);
    }

    #[test]
    fn config_multimodal_text_config() {
        let info = parse_model_config(MULTIMODAL).unwrap();
        assert_eq!(info.architectures, ["Gemma3ForConditionalGeneration"]);
        assert_eq!(info.model_type.as_deref(), Some("gemma3"));
        assert_eq!(info.num_hidden_layers, Some(64));
        assert_eq!(info.hidden_size, Some(5376));
        assert_eq!(info.num_attention_heads, Some(32));
        assert_eq!(info.num_key_value_heads, Some(16));
        assert_eq!(info.max_position_embeddings, Some(131072));
        assert_eq!(info.vocab_size, Some(262208));
        assert_eq!(info.num_experts, None);
    }

    #[test]
    fn config_primer_nivel_gana() {
        let info = parse_model_config(
            br#"{"num_hidden_layers":32,"text_config":{"num_hidden_layers":64}}"#,
        )
        .unwrap();
        assert_eq!(info.num_hidden_layers, Some(32));
    }

    #[test]
    fn config_expertos() {
        let info = parse_model_config(br#"{"num_local_experts":8}"#).unwrap();
        assert_eq!(info.num_experts, Some(8));
    }

    #[test]
    fn config_expertos_toma_el_primer_nombre_presente() {
        let info = parse_model_config(br#"{"num_experts":4,"n_routed_experts":64}"#).unwrap();
        assert_eq!(info.num_experts, Some(4));
        let info = parse_model_config(br#"{"text_config":{"n_routed_experts":64}}"#).unwrap();
        assert_eq!(info.num_experts, Some(64));
    }

    #[test]
    fn config_tipo_erroneo_se_ignora() {
        let info = parse_model_config(
            br#"{"num_hidden_layers":"32","architectures":"X","model_type":3,"hidden_size":8}"#,
        )
        .unwrap();
        assert_eq!(
            info,
            ArchitectureInfo {
                hidden_size: Some(8),
                ..ArchitectureInfo::default()
            }
        );
        assert_eq!(
            parse_model_config(br#"{"num_hidden_layers":"32","architectures":"X"}"#),
            None
        );
    }

    #[test]
    fn config_sin_campos() {
        assert_eq!(parse_model_config(br#"{"bos_token_id":1}"#), None);
        assert_eq!(parse_model_config(b"{}"), None);
    }

    #[test]
    fn config_no_objeto() {
        assert_eq!(parse_model_config(b"null"), None);
        assert_eq!(parse_model_config(&[0xff, 0xfe]), None);
    }
}
