//! Ajustes de muestreo que recomienda quien publica el modelo, ya validados
//! con los rangos del perfil.
use serde::{Deserialize, Serialize};

use super::profile::{
    is_valid_min_p, is_valid_repeat_penalty, is_valid_temperature, is_valid_top_k, is_valid_top_p,
};
use super::provider_store::CachedDefaults;
use crate::hf::{GenerationDefaults, RepoId, SettingsSheet, SourceStatus};

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ProviderSampling {
    pub temperature: Option<f32>,
    pub top_p: Option<f32>,
    pub top_k: Option<u32>,
    pub min_p: Option<f32>,
    pub repeat_penalty: Option<f32>,
}

impl ProviderSampling {
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    /// Lo que no cabe en el perfil se descarta, no se ajusta al límite.
    pub fn from_generation(defaults: &GenerationDefaults) -> Self {
        // El `as` solo estrecha: los valores fuera de rango se descartan después.
        let narrow = |value: Option<f64>| value.map(|v| v as f32);
        Self {
            temperature: narrow(defaults.temperature),
            top_p: narrow(defaults.top_p),
            top_k: defaults.top_k,
            min_p: narrow(defaults.min_p),
            repeat_penalty: narrow(defaults.repetition_penalty),
        }
        .validated()
    }

    /// Aplica los filtros a valores que vienen de otra fuente (GGUF, caché).
    pub fn validated(self) -> Self {
        Self {
            temperature: self.temperature.filter(|v| is_valid_temperature(*v)),
            top_p: self.top_p.filter(|v| is_valid_top_p(*v)),
            top_k: self.top_k.filter(|v| is_valid_top_k(*v)),
            min_p: self.min_p.filter(|v| is_valid_min_p(*v)),
            repeat_penalty: self.repeat_penalty.filter(|v| is_valid_repeat_penalty(*v)),
        }
    }
}

/// De dónde salen los valores de muestreo que se muestran como «del proveedor».
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderStatus {
    Gguf,
    HuggingFace,
    Pending,
    None,
    Restricted,
    Unavailable,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProviderResolution {
    pub status: ProviderStatus,
    pub repo: Option<String>,
    pub values: ProviderSampling,
}

impl ProviderResolution {
    fn new(status: ProviderStatus, repo: Option<&RepoId>, values: ProviderSampling) -> Self {
        Self {
            status,
            repo: repo.map(|r| r.as_str().to_string()),
            values,
        }
    }
}

/// Sin red: el GGUF manda, después la caché del mismo repo y, si no hay, queda pendiente.
pub fn resolve_provider(
    gguf: &ProviderSampling,
    repo: Option<&RepoId>,
    cached: Option<&CachedDefaults>,
) -> ProviderResolution {
    if !gguf.is_empty() {
        return ProviderResolution::new(ProviderStatus::Gguf, None, *gguf);
    }
    let Some(repo) = repo else {
        return ProviderResolution::new(ProviderStatus::Unavailable, None, *gguf);
    };
    // Una entrada de otro repo (cambió `models_dir`) se trata como ausente.
    match cached.filter(|entry| entry.repo == repo.as_str()) {
        Some(entry) => {
            // La caché es un fichero editable a mano: se filtra como cualquier otra fuente.
            let values = entry.values.validated();
            let status = if values.is_empty() {
                ProviderStatus::None
            } else {
                ProviderStatus::HuggingFace
            };
            ProviderResolution::new(status, Some(repo), values)
        }
        None => ProviderResolution::new(ProviderStatus::Pending, Some(repo), *gguf),
    }
}

/// Qué hacer con lo que devolvió Hugging Face.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum CacheDecision {
    Store(ProviderSampling),
    /// Depende del token del usuario: no se cachea.
    Restricted,
}

pub fn cache_entry_for(settings: &SettingsSheet) -> CacheDecision {
    match settings.status {
        SourceStatus::Ok => CacheDecision::Store(
            settings
                .values
                .as_ref()
                .map(ProviderSampling::from_generation)
                .unwrap_or_default(),
        ),
        SourceStatus::Missing => CacheDecision::Store(ProviderSampling::default()),
        SourceStatus::Restricted => CacheDecision::Restricted,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hf::SheetSource;

    #[test]
    fn desde_generation_completo() {
        let defaults = GenerationDefaults {
            temperature: Some(0.6),
            top_p: Some(0.95),
            top_k: Some(20),
            min_p: Some(0.0),
            repetition_penalty: Some(1.05),
            ..GenerationDefaults::default()
        };
        assert_eq!(
            ProviderSampling::from_generation(&defaults),
            ProviderSampling {
                temperature: Some(0.6),
                top_p: Some(0.95),
                top_k: Some(20),
                min_p: Some(0.0),
                repeat_penalty: Some(1.05),
            }
        );
    }

    #[test]
    fn desde_generation_temperatura_fuera_del_perfil() {
        let defaults = GenerationDefaults {
            temperature: Some(3.0),
            top_p: Some(0.9),
            ..GenerationDefaults::default()
        };
        let sampling = ProviderSampling::from_generation(&defaults);
        assert_eq!(sampling.temperature, None);
        assert_eq!(sampling.top_p, Some(0.9));
    }

    #[test]
    fn desde_generation_top_k_sobre_mil() {
        let defaults = GenerationDefaults {
            top_k: Some(5000),
            ..GenerationDefaults::default()
        };
        assert_eq!(ProviderSampling::from_generation(&defaults).top_k, None);
    }

    #[test]
    fn desde_generation_repeat_penalty_sobre_dos() {
        let defaults = GenerationDefaults {
            repetition_penalty: Some(5.0),
            ..GenerationDefaults::default()
        };
        assert_eq!(
            ProviderSampling::from_generation(&defaults).repeat_penalty,
            None
        );
    }

    #[test]
    fn desde_generation_ignora_max_tokens_y_do_sample() {
        let defaults = GenerationDefaults {
            max_new_tokens: Some(512),
            do_sample: Some(false),
            ..GenerationDefaults::default()
        };
        assert!(ProviderSampling::from_generation(&defaults).is_empty());
    }

    #[test]
    fn validated_descarta_nan_e_infinito() {
        let sampling = ProviderSampling {
            temperature: Some(f32::NAN),
            top_p: Some(f32::INFINITY),
            ..ProviderSampling::default()
        }
        .validated();
        assert_eq!(sampling.temperature, None);
        assert_eq!(sampling.top_p, None);
    }

    fn with_temperature(temperature: f32) -> ProviderSampling {
        ProviderSampling {
            temperature: Some(temperature),
            ..ProviderSampling::default()
        }
    }

    fn cached(repo: &str, values: ProviderSampling) -> CachedDefaults {
        CachedDefaults {
            repo: repo.to_string(),
            values,
        }
    }

    fn repo(raw: &str) -> RepoId {
        RepoId::parse(raw).unwrap()
    }

    #[test]
    fn resolver_gguf_gana() {
        let hf = cached("o/r", with_temperature(0.7));
        let resolution = resolve_provider(&with_temperature(0.6), Some(&repo("o/r")), Some(&hf));
        assert_eq!(resolution.status, ProviderStatus::Gguf);
        assert_eq!(resolution.values.temperature, Some(0.6));
        assert_eq!(resolution.repo, None);
    }

    #[test]
    fn resolver_sin_repo() {
        let resolution = resolve_provider(&ProviderSampling::default(), None, None);
        assert_eq!(resolution.status, ProviderStatus::Unavailable);
        assert!(resolution.values.is_empty());
    }

    #[test]
    fn resolver_cache_con_valores() {
        let values = ProviderSampling {
            top_k: Some(20),
            ..ProviderSampling::default()
        };
        let hf = cached("o/r", values);
        let resolution =
            resolve_provider(&ProviderSampling::default(), Some(&repo("o/r")), Some(&hf));
        assert_eq!(resolution.status, ProviderStatus::HuggingFace);
        assert_eq!(resolution.repo.as_deref(), Some("o/r"));
        assert_eq!(resolution.values.top_k, Some(20));
    }

    #[test]
    fn resolver_cache_vacia() {
        let hf = cached("o/r", ProviderSampling::default());
        let resolution =
            resolve_provider(&ProviderSampling::default(), Some(&repo("o/r")), Some(&hf));
        assert_eq!(resolution.status, ProviderStatus::None);
        assert_eq!(resolution.repo.as_deref(), Some("o/r"));
        assert!(resolution.values.is_empty());
    }

    #[test]
    fn resolver_cache_fuera_de_rango() {
        let hf = cached("o/r", with_temperature(9.0));
        let resolution =
            resolve_provider(&ProviderSampling::default(), Some(&repo("o/r")), Some(&hf));
        assert_eq!(resolution.status, ProviderStatus::None);
        assert!(resolution.values.is_empty());
    }

    #[test]
    fn resolver_sin_cache() {
        let resolution = resolve_provider(&ProviderSampling::default(), Some(&repo("o/r")), None);
        assert_eq!(resolution.status, ProviderStatus::Pending);
        assert_eq!(resolution.repo.as_deref(), Some("o/r"));
    }

    #[test]
    fn resolver_cache_de_otro_repo() {
        let hf = cached("x/y", with_temperature(0.7));
        let resolution =
            resolve_provider(&ProviderSampling::default(), Some(&repo("o/r")), Some(&hf));
        assert_eq!(resolution.status, ProviderStatus::Pending);
        assert!(resolution.values.is_empty());
    }

    fn settings(status: SourceStatus, temperature: Option<f64>) -> SettingsSheet {
        SettingsSheet {
            status,
            source: SheetSource::Base,
            values: temperature.map(|t| GenerationDefaults {
                temperature: Some(t),
                ..GenerationDefaults::default()
            }),
        }
    }

    #[test]
    fn decision_ok_con_valores() {
        let decision = cache_entry_for(&settings(SourceStatus::Ok, Some(0.7)));
        assert_eq!(decision, CacheDecision::Store(with_temperature(0.7)));
    }

    #[test]
    fn decision_ok_todo_fuera_de_rango() {
        let decision = cache_entry_for(&settings(SourceStatus::Ok, Some(9.0)));
        assert_eq!(decision, CacheDecision::Store(ProviderSampling::default()));
    }

    #[test]
    fn decision_ok_sin_valores() {
        let decision = cache_entry_for(&settings(SourceStatus::Ok, None));
        assert_eq!(decision, CacheDecision::Store(ProviderSampling::default()));
    }

    #[test]
    fn decision_missing() {
        let decision = cache_entry_for(&settings(SourceStatus::Missing, None));
        assert_eq!(decision, CacheDecision::Store(ProviderSampling::default()));
    }

    #[test]
    fn decision_restricted() {
        let decision = cache_entry_for(&settings(SourceStatus::Restricted, None));
        assert_eq!(decision, CacheDecision::Restricted);
    }

    #[test]
    fn json_provider_status_snake_case() {
        let json = serde_json::to_string(&ProviderStatus::HuggingFace).unwrap();
        assert_eq!(json, "\"hugging_face\"");
    }
}
