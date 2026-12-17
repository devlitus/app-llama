//! Ajustes de muestreo que recomienda quien publica el modelo, ya validados
//! con los rangos del perfil.
use serde::{Deserialize, Serialize};

use super::profile::{
    is_valid_min_p, is_valid_repeat_penalty, is_valid_temperature, is_valid_top_k, is_valid_top_p,
};
use crate::hf::GenerationDefaults;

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

#[cfg(test)]
mod tests {
    use super::*;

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
}
