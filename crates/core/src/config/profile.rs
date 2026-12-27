//! Perfil de ejecución por modelo: tipos, valores por defecto y validación.
use serde::{Deserialize, Serialize};

use super::provider::ProviderSampling;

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
const DEFAULT_TOP_K: u32 = 40;
const MAX_TOP_K: u32 = 1000;
const DEFAULT_MIN_P: f32 = 0.05;
const DEFAULT_REPEAT_PENALTY: f32 = 1.0;
const MAX_REPEAT_PENALTY: f32 = 2.0;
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
    pub top_k: u32,
    pub min_p: f32,
    pub repeat_penalty: f32,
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
            top_k: DEFAULT_TOP_K,
            min_p: DEFAULT_MIN_P,
            repeat_penalty: DEFAULT_REPEAT_PENALTY,
        }
    }
}

/// Metadatos del modelo que condicionan los valores por defecto y los rangos.
/// `config` no depende de `gguf`: quien lee el GGUF los traduce a esta forma.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ModelHints {
    pub context_length: Option<u32>,
    pub block_count: Option<u32>,
    pub has_chat_template: bool,
    pub sampling: ProviderSampling,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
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
        ..apply_sampling(ModelProfile::default(), &hints.sampling)
    }
}

fn apply_sampling(profile: ModelProfile, sampling: &ProviderSampling) -> ModelProfile {
    ModelProfile {
        temperature: sampling.temperature.unwrap_or(profile.temperature),
        top_p: sampling.top_p.unwrap_or(profile.top_p),
        top_k: sampling.top_k.unwrap_or(profile.top_k),
        min_p: sampling.min_p.unwrap_or(profile.min_p),
        repeat_penalty: sampling.repeat_penalty.unwrap_or(profile.repeat_penalty),
        ..profile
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
        check_range(
            "temperature",
            is_valid_temperature(profile.temperature),
            format!("debe estar entre 0 y {MAX_TEMPERATURE}"),
        ),
        check_range(
            "top_p",
            is_valid_top_p(profile.top_p),
            "debe estar entre 0 y 1".to_string(),
        ),
        check_range(
            "top_k",
            is_valid_top_k(profile.top_k),
            format!("debe estar entre 0 y {MAX_TOP_K}"),
        ),
        check_range(
            "min_p",
            is_valid_min_p(profile.min_p),
            "debe estar entre 0 y 1".to_string(),
        ),
        check_range(
            "repeat_penalty",
            is_valid_repeat_penalty(profile.repeat_penalty),
            format!("debe ser mayor que 0 y como máximo {MAX_REPEAT_PENALTY}"),
        ),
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

fn check_range(field: &'static str, is_valid: bool, reason: String) -> Option<FieldError> {
    (!is_valid).then(|| FieldError::new(field, reason))
}

/// Los rangos que acepta el perfil. `NaN` e infinito nunca son válidos.
pub fn is_valid_temperature(value: f32) -> bool {
    (0.0..=MAX_TEMPERATURE).contains(&value)
}

pub fn is_valid_top_p(value: f32) -> bool {
    is_probability(value)
}

pub fn is_valid_top_k(value: u32) -> bool {
    value <= MAX_TOP_K
}

pub fn is_valid_min_p(value: f32) -> bool {
    is_probability(value)
}

pub fn is_valid_repeat_penalty(value: f32) -> bool {
    value > 0.0 && value <= MAX_REPEAT_PENALTY
}

fn is_probability(value: f32) -> bool {
    (0.0..=1.0).contains(&value)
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
            sampling: ProviderSampling::default(),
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
        assert_eq!(profile.top_k, 40);
        assert_eq!(profile.min_p, 0.05);
        assert_eq!(profile.repeat_penalty, 1.0);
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
    fn defecto_aplica_valores_del_proveedor() {
        let h = ModelHints {
            sampling: ProviderSampling {
                temperature: Some(0.6),
                top_p: Some(0.9),
                top_k: Some(20),
                min_p: Some(0.1),
                repeat_penalty: Some(1.05),
            },
            ..hints(None, true)
        };
        let profile = default_profile(&h);
        assert_eq!(profile.temperature, 0.6);
        assert_eq!(profile.top_p, 0.9);
        assert_eq!(profile.top_k, 20);
        assert_eq!(profile.min_p, 0.1);
        assert_eq!(profile.repeat_penalty, 1.05);
    }

    #[test]
    fn defecto_conserva_valores_de_la_app_si_el_proveedor_no_los_da() {
        let h = ModelHints {
            sampling: ProviderSampling {
                temperature: Some(0.6),
                ..ProviderSampling::default()
            },
            ..hints(None, true)
        };
        let profile = default_profile(&h);
        assert_eq!(profile.top_p, 0.95);
        assert_eq!(profile.top_k, 40);
        assert_eq!(profile.min_p, 0.05);
        assert_eq!(profile.repeat_penalty, 1.0);
    }

    #[test]
    fn defecto_sin_valores_del_proveedor_igual_que_hoy() {
        let h = hints(Some(2048), true);
        assert_eq!(
            default_profile(&h),
            ModelProfile {
                ctx_size: 2048,
                ..ModelProfile::default()
            }
        );
    }

    #[test]
    fn defecto_con_proveedor_es_valido() {
        let h = ModelHints {
            sampling: ProviderSampling {
                temperature: Some(2.0),
                top_p: Some(0.9),
                top_k: Some(1000),
                min_p: Some(0.0),
                repeat_penalty: Some(1.05),
            },
            ..hints(None, true)
        };
        assert_eq!(validate(&default_profile(&h), &h), Ok(()));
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
    fn valida_batch_sobre_el_maximo() {
        let with_batch = |batch_size| ModelProfile {
            batch_size,
            ..valid_profile()
        };
        let h = hints(None, true);
        assert_eq!(
            validate_with(with_batch(65537), &h),
            Err(vec!["batch_size"])
        );
        assert_eq!(validate_with(with_batch(65536), &h), Ok(()));
    }

    #[test]
    fn valida_temperatura_sobre_el_maximo() {
        let with_temperature = |temperature| ModelProfile {
            temperature,
            ..valid_profile()
        };
        let h = hints(None, true);
        assert_eq!(
            validate_with(with_temperature(2.1), &h),
            Err(vec!["temperature"])
        );
        assert_eq!(validate_with(with_temperature(2.0), &h), Ok(()));
    }

    #[test]
    fn valida_top_p_negativo() {
        let profile = ModelProfile {
            top_p: -0.01,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["top_p"])
        );
    }

    #[test]
    fn valida_ctx_igual_al_del_modelo() {
        let profile = ModelProfile {
            ctx_size: 4096,
            ..valid_profile()
        };
        assert_eq!(validate_with(profile, &hints(Some(4096), true)), Ok(()));
    }

    #[test]
    fn valida_plantilla_de_64_caracteres() {
        let profile = ModelProfile {
            chat_template: Some("a".repeat(64)),
            ..valid_profile()
        };
        assert_eq!(validate_with(profile, &hints(None, true)), Ok(()));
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

    #[test]
    fn valida_top_k_limites() {
        let with_top_k = |top_k| ModelProfile {
            top_k,
            ..valid_profile()
        };
        let h = hints(None, true);
        assert_eq!(validate_with(with_top_k(0), &h), Ok(()));
        assert_eq!(validate_with(with_top_k(1000), &h), Ok(()));
        assert_eq!(validate_with(with_top_k(1001), &h), Err(vec!["top_k"]));
    }

    #[test]
    fn valida_min_p_fuera_de_rango() {
        for min_p in [1.5, -0.1] {
            let profile = ModelProfile {
                min_p,
                ..valid_profile()
            };
            assert_eq!(
                validate_with(profile, &hints(None, true)),
                Err(vec!["min_p"])
            );
        }
    }

    #[test]
    fn valida_repeat_penalty_limites() {
        let with_penalty = |repeat_penalty| ModelProfile {
            repeat_penalty,
            ..valid_profile()
        };
        let h = hints(None, true);
        assert_eq!(
            validate_with(with_penalty(0.0), &h),
            Err(vec!["repeat_penalty"])
        );
        assert_eq!(validate_with(with_penalty(0.01), &h), Ok(()));
        assert_eq!(validate_with(with_penalty(2.0), &h), Ok(()));
        assert_eq!(
            validate_with(with_penalty(2.01), &h),
            Err(vec!["repeat_penalty"])
        );
    }

    #[test]
    fn valida_varios_errores_en_orden() {
        let profile = ModelProfile {
            top_p: 2.0,
            top_k: 5000,
            repeat_penalty: 0.0,
            ..valid_profile()
        };
        assert_eq!(
            validate_with(profile, &hints(None, true)),
            Err(vec!["top_p", "top_k", "repeat_penalty"])
        );
    }

    #[test]
    fn serde_perfil_antiguo_sin_campos_nuevos() {
        let old = r#"{"ctx_size":4096,"n_gpu_layers":"Auto","threads":null,"batch_size":2048,
            "port":8080,"flash_attn":"Auto","chat_template":null,"temperature":0.8,"top_p":0.95}"#;
        let profile: ModelProfile = serde_json::from_str(old).expect("deserializa");
        assert_eq!(profile.top_k, 40);
        assert_eq!(profile.min_p, 0.05);
        assert_eq!(profile.repeat_penalty, 1.0);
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
