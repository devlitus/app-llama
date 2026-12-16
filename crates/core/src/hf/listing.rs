//! Qué resultados de la búsqueda se muestran: modelos de texto que caben en el equipo.
use serde::Serialize;

use super::fit::{Fit, MemoryBudget};
use super::hint::FitHint;
use super::model::ModelSummary;
use super::service::SearchItem;

/// Tareas de HF que sirve `llama-server` como chat (los multimodales, solo con texto).
pub const TEXT_PIPELINE_TAGS: [&str; 2] = ["text-generation", "image-text-to-text"];

/// Resultados ocultos por no caber en el equipo, que es lo único que cuenta la UI.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct HiddenCounts {
    pub no_fit: u32,
    pub unknown_size: u32,
}

impl HiddenCounts {
    pub fn add(&mut self, other: HiddenCounts) {
        self.no_fit = self.no_fit.saturating_add(other.no_fit);
        self.unknown_size = self.unknown_size.saturating_add(other.unknown_size);
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Visibility {
    Visible,
    NotText,
    HiddenNoFit,
    HiddenUnknownSize,
}

/// Sin memoria detectada no se puede decidir qué cabe, así que no se filtra.
pub fn fit_filter_active(budget: &MemoryBudget) -> bool {
    budget.gpu_bytes.is_some() || budget.ram_bytes.is_some()
}

/// Sin tarea declarada, la plantilla de chat en el GGUF es la única pista de que es un chat.
pub fn is_text_model(model: &ModelSummary) -> bool {
    match model.pipeline_tag.as_deref() {
        Some(tag) => TEXT_PIPELINE_TAGS.contains(&tag),
        None => model
            .gguf
            .as_ref()
            .is_some_and(|gguf| gguf.has_chat_template),
    }
}

pub fn visibility(model: &ModelSummary, hint: Option<&FitHint>, filter: bool) -> Visibility {
    if !is_text_model(model) {
        return Visibility::NotText;
    }
    if !filter {
        return Visibility::Visible;
    }
    match hint {
        None => Visibility::HiddenUnknownSize,
        Some(hint) => match hint.fit {
            Some(Fit::Gpu | Fit::Ram) => Visibility::Visible,
            Some(Fit::NoFit) | None => Visibility::HiddenNoFit,
        },
    }
}

/// Conserva el orden; lo que no es de texto se descarta sin contarlo.
pub fn partition_visible(items: Vec<SearchItem>, filter: bool) -> (Vec<SearchItem>, HiddenCounts) {
    let mut visible = Vec::new();
    let mut hidden = HiddenCounts::default();
    for item in items {
        match visibility(&item.model, item.hint.as_ref(), filter) {
            Visibility::Visible => visible.push(item),
            Visibility::NotText => {}
            Visibility::HiddenNoFit => hidden.no_fit = hidden.no_fit.saturating_add(1),
            Visibility::HiddenUnknownSize => {
                hidden.unknown_size = hidden.unknown_size.saturating_add(1);
            }
        }
    }
    (visible, hidden)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hf::memory::MemoryEstimate;
    use crate::hf::model::{Gated, GgufInfo};
    use crate::runtime::{Arch, GpuInfo, HardwareInfo, Os};

    fn gguf(has_chat_template: bool) -> GgufInfo {
        GgufInfo {
            total: Some(8_000_000_000),
            architecture: None,
            context_length: None,
            has_chat_template,
            eos_token: None,
        }
    }

    fn model(id: &str, tag: Option<&str>, gguf: Option<GgufInfo>) -> ModelSummary {
        ModelSummary {
            id: id.to_owned(),
            downloads: 0,
            likes: 0,
            gated: Gated::Open,
            last_modified: None,
            pipeline_tag: tag.map(str::to_owned),
            gguf,
        }
    }

    fn text(tag: &str) -> ModelSummary {
        model("a/b", Some(tag), Some(gguf(false)))
    }

    fn hint(fit: Option<Fit>) -> FitHint {
        FitHint {
            estimate: MemoryEstimate {
                bytes: 1,
                kv_included: true,
            },
            fit,
        }
    }

    fn item(id: &str, tag: &str, fit: Option<Option<Fit>>) -> SearchItem {
        SearchItem {
            model: model(id, Some(tag), Some(gguf(false))),
            hint: fit.map(hint),
        }
    }

    fn rtx_budget() -> MemoryBudget {
        MemoryBudget::from_hardware(&HardwareInfo {
            os: Os::Windows,
            arch: Arch::X86_64,
            avx2: true,
            avx512: false,
            gpus: vec![GpuInfo {
                name: "GPU".to_owned(),
                vram_mib: Some(12282),
            }],
            driver_cuda: None,
            vulkan_available: false,
            metal: false,
            ram_bytes: Some(34_359_738_368),
        })
    }

    fn ids(items: &[SearchItem]) -> Vec<&str> {
        items.iter().map(|item| item.model.id.as_str()).collect()
    }

    #[test]
    fn texto_generacion_es_texto() {
        assert!(is_text_model(&text("text-generation")));
    }

    #[test]
    fn multimodal_es_texto() {
        assert!(is_text_model(&text("image-text-to-text")));
    }

    #[test]
    fn tts_no_es_texto() {
        assert!(!is_text_model(&text("text-to-speech")));
    }

    #[test]
    fn text2text_no_es_texto() {
        assert!(!is_text_model(&text("text2text-generation")));
    }

    #[test]
    fn sin_tarea_con_plantilla_es_texto() {
        assert!(is_text_model(&model("a/b", None, Some(gguf(true)))));
    }

    #[test]
    fn sin_tarea_sin_plantilla_no_es_texto() {
        assert!(!is_text_model(&model("a/b", None, Some(gguf(false)))));
    }

    #[test]
    fn sin_tarea_sin_gguf_no_es_texto() {
        assert!(!is_text_model(&model("a/b", None, None)));
    }

    #[test]
    fn tarea_en_mayusculas_no_es_texto() {
        assert!(!is_text_model(&text("Text-Generation")));
    }

    #[test]
    fn no_texto_aunque_quepa() {
        let result = visibility(&text("text-to-speech"), Some(&hint(Some(Fit::Gpu))), true);
        assert_eq!(result, Visibility::NotText);
    }

    #[test]
    fn no_texto_sin_filtro_de_encaje() {
        let result = visibility(&text("feature-extraction"), None, false);
        assert_eq!(result, Visibility::NotText);
    }

    #[test]
    fn particion_no_cuenta_no_texto() {
        let items = vec![
            item("tts", "text-to-speech", Some(Some(Fit::Gpu))),
            item("multi", "image-text-to-text", Some(Some(Fit::Gpu))),
            item("big", "text-generation", Some(Some(Fit::NoFit))),
        ];
        let (visible, hidden) = partition_visible(items, true);
        assert_eq!(ids(&visible), ["multi"]);
        assert_eq!(
            hidden,
            HiddenCounts {
                no_fit: 1,
                unknown_size: 0
            }
        );
    }

    #[test]
    fn filtro_activo_con_gpu_y_ram() {
        assert!(fit_filter_active(&rtx_budget()));
    }

    #[test]
    fn filtro_activo_solo_ram() {
        let budget = MemoryBudget {
            gpu_bytes: None,
            ram_bytes: Some(1),
            unified: false,
            usable_percent: 80,
        };
        assert!(fit_filter_active(&budget));
    }

    #[test]
    fn filtro_inactivo_presupuesto_desconocido() {
        assert!(!fit_filter_active(&MemoryBudget::unknown()));
    }

    #[test]
    fn visible_gpu() {
        let result = visibility(&text("text-generation"), Some(&hint(Some(Fit::Gpu))), true);
        assert_eq!(result, Visibility::Visible);
    }

    #[test]
    fn visible_ram() {
        let result = visibility(&text("text-generation"), Some(&hint(Some(Fit::Ram))), true);
        assert_eq!(result, Visibility::Visible);
    }

    #[test]
    fn oculto_no_cabe() {
        let hint = hint(Some(Fit::NoFit));
        let result = visibility(&text("text-generation"), Some(&hint), true);
        assert_eq!(result, Visibility::HiddenNoFit);
    }

    #[test]
    fn oculto_fit_indeterminado() {
        let result = visibility(&text("text-generation"), Some(&hint(None)), true);
        assert_eq!(result, Visibility::HiddenNoFit);
    }

    #[test]
    fn oculto_sin_tamano() {
        let result = visibility(&text("text-generation"), None, true);
        assert_eq!(result, Visibility::HiddenUnknownSize);
    }

    #[test]
    fn sin_filtro_todo_visible() {
        let model = text("text-generation");
        assert_eq!(visibility(&model, None, false), Visibility::Visible);
        let no_fit = hint(Some(Fit::NoFit));
        assert_eq!(
            visibility(&model, Some(&no_fit), false),
            Visibility::Visible
        );
    }

    #[test]
    fn particion_conserva_orden_y_cuenta() {
        let items = vec![
            item("gpu", "text-generation", Some(Some(Fit::Gpu))),
            item("nofit", "text-generation", Some(Some(Fit::NoFit))),
            item("nosize", "text-generation", None),
            item("ram", "text-generation", Some(Some(Fit::Ram))),
            item("indet", "text-generation", Some(None)),
        ];
        let (visible, hidden) = partition_visible(items, true);
        assert_eq!(ids(&visible), ["gpu", "ram"]);
        assert_eq!(
            hidden,
            HiddenCounts {
                no_fit: 2,
                unknown_size: 1
            }
        );
    }

    #[test]
    fn particion_vacia() {
        let (visible, hidden) = partition_visible(Vec::new(), true);
        assert!(visible.is_empty());
        assert_eq!(hidden, HiddenCounts::default());
    }

    #[test]
    fn hidden_counts_suma_saturada() {
        let mut counts = HiddenCounts {
            no_fit: u32::MAX,
            unknown_size: 1,
        };
        counts.add(HiddenCounts {
            no_fit: 1,
            unknown_size: 2,
        });
        assert_eq!(
            counts,
            HiddenCounts {
                no_fit: u32::MAX,
                unknown_size: 3
            }
        );
    }
}
