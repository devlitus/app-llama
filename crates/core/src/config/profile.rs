//! Perfil de ejecución por modelo: tipos, valores por defecto y validación.
use serde::{Deserialize, Serialize};

const DEFAULT_CTX_SIZE: u32 = 4096;
const CTX_SIZE_CAP: u32 = 8192;
/// Contexto mínimo que acepta `validate`.
pub const MIN_CTX_SIZE: u32 = 128;
const DEFAULT_BATCH_SIZE: u32 = 2048;
const MAX_BATCH_SIZE: u32 = 65536;
const DEFAULT_PORT: u16 = 8080;
const MIN_PORT: u16 = 1024;
const DEFAULT_TEMPERATURE: f32 = 0.8;
const MAX_TEMPERATURE: f32 = 2.0;
const DEFAULT_TOP_P: f32 = 0.95;
const FALLBACK_CHAT_TEMPLATE: &str = "chatml";
const MAX_CHAT_TEMPLATE_CHARS: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum GpuLayers {
    Auto,
    All,
    Exact(u32),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FlashAttn {
    Auto,
    On,
    Off,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ModelProfile {
    pub ctx_size: u32,
    pub n_gpu_layers: GpuLayers,
    pub threads: Option<u32>,
    pub batch_size: u32,
    pub port: u16,
    pub flash_attn: FlashAttn,
    pub chat_template: Option<String>,
    pub temperature: f32,
    pub top_p: f32,
}

impl Default for ModelProfile {
    fn default() -> Self {
        Self {
            ctx_size: DEFAULT_CTX_SIZE,
            n_gpu_layers: GpuLayers::Auto,
            threads: None,
            batch_size: DEFAULT_BATCH_SIZE,
            port: DEFAULT_PORT,
            flash_attn: FlashAttn::Auto,
            chat_template: None,
            temperature: DEFAULT_TEMPERATURE,
            top_p: DEFAULT_TOP_P,
        }
    }
}

/// Metadatos del modelo que condicionan los valores por defecto y los rangos.
/// `config` no depende de `gguf`: quien lee el GGUF los traduce a esta forma.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ModelHints {
    pub context_length: Option<u32>,
    pub block_count: Option<u32>,
    pub has_chat_template: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FieldError {
    pub field: &'static str,
    pub reason: String,
}

impl FieldError {
    fn new(field: &'static str, reason: impl Into<String>) -> Self {
        Self {
            field,
            reason: reason.into(),
        }
    }
}

pub fn default_profile(hints: &ModelHints) -> ModelProfile {
    ModelProfile {
        ctx_size: hints
            .context_length
            .map_or(DEFAULT_CTX_SIZE, |len| len.min(CTX_SIZE_CAP)),
        chat_template: (!hints.has_chat_template).then(|| FALLBACK_CHAT_TEMPLATE.to_string()),
        ..ModelProfile::default()
    }
}

/// Devuelve todos los errores, no solo el primero.
pub fn validate(profile: &ModelProfile, hints: &ModelHints) -> Result<(), Vec<FieldError>> {
    let errors: Vec<FieldError> = [
        check_ctx_size(profile.ctx_size, hints.context_length),
        check_gpu_layers(profile.n_gpu_layers, hints.block_count),
        check_threads(profile.threads),
        check_batch_size(profile.batch_size),
        check_port(profile.port),
        check_unit_range("temperature", profile.temperature, MAX_TEMPERATURE),
        check_unit_range("top_p", profile.top_p, 1.0),
        check_chat_template(profile.chat_template.as_deref()),
    ]
    .into_iter()
    .flatten()
    .collect();
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

fn check_ctx_size(ctx_size: u32, context_length: Option<u32>) -> Option<FieldError> {
    let max = context_length.unwrap_or(u32::MAX);
    if (MIN_CTX_SIZE..=max).contains(&ctx_size) {
        return None;
    }
    let reason = match context_length {
        Some(len) => format!("debe estar entre {MIN_CTX_SIZE} y {len}"),
        None => format!("debe ser al menos {MIN_CTX_SIZE}"),
    };
    Some(FieldError::new("ctx_size", reason))
}

fn check_gpu_layers(layers: GpuLayers, block_count: Option<u32>) -> Option<FieldError> {
    let (GpuLayers::Exact(n), Some(blocks)) = (layers, block_count) else {
        return None;
    };
    let max = blocks.saturating_add(1);
    (n > max).then(|| FieldError::new("n_gpu_layers", format!("no puede superar {max}")))
}

fn check_threads(threads: Option<u32>) -> Option<FieldError> {
    (threads == Some(0)).then(|| FieldError::new("threads", "debe ser al menos 1"))
}

fn check_batch_size(batch_size: u32) -> Option<FieldError> {
    (!(1..=MAX_BATCH_SIZE).contains(&batch_size)).then(|| {
        FieldError::new(
            "batch_size",
            format!("debe estar entre 1 y {MAX_BATCH_SIZE}"),
        )
    })
}

fn check_port(port: u16) -> Option<FieldError> {
    (port < MIN_PORT)
        .then(|| FieldError::new("port", format!("debe estar entre {MIN_PORT} y 65535")))
}

fn check_unit_range(field: &'static str, value: f32, max: f32) -> Option<FieldError> {
    (!(0.0..=max).contains(&value))
        .then(|| FieldError::new(field, format!("debe estar entre 0 y {max}")))
}

fn check_chat_template(template: Option<&str>) -> Option<FieldError> {
    let template = template?;
    if template.trim().is_empty() {
        return Some(FieldError::new("chat_template", "no puede estar vacía"));
    }
    (template.chars().count() > MAX_CHAT_TEMPLATE_CHARS).then(|| {
        FieldError::new(
            "chat_template",
            format!("no puede superar {MAX_CHAT_TEMPLATE_CHARS} caracteres"),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hints(context_length: Option<u32>, has_chat_template: bool) -> ModelHints {
        ModelHints {
            context_length,
            block_count: Some(32),
            has_chat_template,
        }
    }

    fn fields(errors: Vec<FieldError>) -> Vec<&'static str> {
        errors.into_iter().map(|e| e.field).collect()
    }

    fn validate_with(profile: ModelProfile, hints: &ModelHints) -> Result<(), Vec<&'static str>> {
        validate(&profile, hints).map_err(fields)
    }

    fn valid_profile() -> ModelProfile {
        ModelProfile::default()
    }

    #[test]
    fn defecto_contexto_largo_se_limita() {
        assert_eq!(default_profile(&hints(Some(32768), true)).ctx_size, 8192);
    }

    #[test]
    fn defecto_contexto_corto_se_respeta() {
        assert_eq!(default_profile(&hints(Some(2048), true)).ctx_size, 2048);
    }

    #[test]
    fn defecto_sin_contexto() {
        assert_eq!(default_profile(&hints(None, true)).ctx_size, 4096);
    }

    #[test]
    fn defecto_con_plantilla_usa_la_del_modelo() {
        assert_eq!(default_profile(&hints(None, true)).chat_template, None);
    }

    #[test]
    fn defecto_sin_plantilla_usa_chatml() {
        assert_eq!(
            default_profile(&hints(None, false)).chat_template,
            Some("chatml".to_string())
        );
    }

    fn assert_common_defaults(profile: &ModelProfile) {
        assert_eq!(profile.n_gpu_layers, GpuLayers::Auto);
        assert_eq!(profile.threads, None);
        assert_eq!(profile.batch_size, 2048);
        assert_eq!(profile.port, 8080);
        assert_eq!(profile.flash_attn, FlashAttn::Auto);
        assert_eq!(profile.temperature, 0.8);
        assert_eq!(profile.top_p, 0.95);
    }

    #[test]
    fn defecto_resto_de_valores() {
        assert_common_defaults(&default_profile(&hints(Some(32768), false)));
    }

    #[test]
    fn default_del_perfil() {
        let profile = ModelProfile::default();
        assert_eq!(profile.ctx_size, 4096);
        assert_eq!(profile.chat_template, None);
        assert_common_defaults(&profile);
    }

    #[test]
    fn valida_perfil_por_defecto() {
        let h = hints(Some(32768), true);
        assert_eq!(validate(&default_profile(&h), &h), Ok(()));
    }

    #[test]
    fn valida_top_p_fuera_de_rango() {
        let profile = ModelProfile {
            top_p: 1.5,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["top_p"])
        );
    }

    #[test]
    fn valida_temperatura_negativa() {
        let profile = ModelProfile {
            temperature: -0.1,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["temperature"])
        );
    }

    #[test]
    fn valida_puerto_privilegiado() {
        let profile = ModelProfile {
            port: 80,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["port"])
        );
    }

    #[test]
    fn valida_puerto_limite_inferior() {
        let profile = ModelProfile {
            port: 1024,
            ..valid_profile()
        };
        assert_eq!(validate_with(profile, &hints(None, true)), Ok(()));
    }

    #[test]
    fn valida_capas_gpu_sobre_bloques() {
        let profile = ModelProfile {
            n_gpu_layers: GpuLayers::Exact(34),
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["n_gpu_layers"])
        );
    }

    #[test]
    fn valida_capas_gpu_en_el_limite() {
        let profile = ModelProfile {
            n_gpu_layers: GpuLayers::Exact(33),
            ..valid_profile()
        };
        assert_eq!(validate_with(profile, &hints(None, true)), Ok(()));
    }

    #[test]
    fn valida_capas_gpu_sin_bloques() {
        let profile = ModelProfile {
            n_gpu_layers: GpuLayers::Exact(500),
            ..valid_profile()
        };
        let h = ModelHints {
            block_count: None,
            ..hints(None, true)
        };
        assert_eq!(validate_with(profile, &h), Ok(()));
    }

    #[test]
    fn valida_ctx_sobre_el_del_modelo() {
        let profile = ModelProfile {
            ctx_size: 4097,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(Some(4096), true)),
            Err(vec!["ctx_size"])
        );
    }

    #[test]
    fn valida_ctx_minimo() {
        let profile = ModelProfile {
            ctx_size: 127,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["ctx_size"])
        );
    }

    #[test]
    fn valida_threads_cero() {
        let profile = ModelProfile {
            threads: Some(0),
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["threads"])
        );
    }

    #[test]
    fn valida_batch_cero() {
        let profile = ModelProfile {
            batch_size: 0,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["batch_size"])
        );
    }

    #[test]
    fn valida_plantilla_vacia() {
        let profile = ModelProfile {
            chat_template: Some("  ".to_string()),
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["chat_template"])
        );
    }

    #[test]
    fn valida_plantilla_demasiado_larga() {
        let profile = ModelProfile {
            chat_template: Some("a".repeat(65)),
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["chat_template"])
        );
    }

    #[test]
    fn valida_varios_errores_a_la_vez() {
        let profile = ModelProfile {
            top_p: 2.0,
            port: 1,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["port", "top_p"])
        );
    }

    fn profile_with_variants() -> ModelProfile {
        ModelProfile {
            n_gpu_layers: GpuLayers::Exact(20),
            flash_attn: FlashAttn::On,
            chat_template: Some("llama3".to_string()),
            ..valid_profile()
        }
    }

    #[test]
    fn serde_ida_y_vuelta() {
        let profile = profile_with_variants();
        let json = serde_json::to_string(&profile).expect("serializa");
        let back: ModelProfile = serde_json::from_str(&json).expect("deserializa");
        assert_eq!(back, profile);
    }

    #[test]
    fn serde_forma_por_defecto() {
        let value = serde_json::to_value(profile_with_variants()).expect("serializa");
        assert_eq!(value["n_gpu_layers"], serde_json::json!({"Exact": 20}));
        assert_eq!(value["flash_attn"], serde_json::json!("On"));
    }
}
