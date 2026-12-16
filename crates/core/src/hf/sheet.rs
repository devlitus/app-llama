//! Montaje de la ficha técnica a partir de lo que publica el proveedor.
//!
//! Es puro: recibe los datos ya descargados y parseados (`ModelInfo`, texto del
//! README, `ArchitectureInfo` y `GenerationDefaults`) para que quien hace las
//! peticiones solo tenga que traducir «404», «401/403» o «JSON sin campos útiles»
//! a [`Fetched`]. Los ajustes y la arquitectura salen de un único fichero, nunca
//! mezclado campo a campo; el bloque proveedor sí completa campo a campo con la
//! info del repo GGUF (D11).

use serde::Serialize;

use super::card::{CardSection, card_sections, card_summary};
use super::model::{Gated, ModelInfo};
use super::provider_config::{ArchitectureInfo, GenerationDefaults};

const MAX_TAGS: usize = 12;
const EXCLUDED_TAG_PREFIXES: [&str; 7] = [
    "base_model:",
    "license:",
    "region:",
    "deploy:",
    "dataset:",
    "arxiv:",
    "doi:",
];
const EXCLUDED_TAGS: [&str; 9] = [
    "endpoints_compatible",
    "autotrain_compatible",
    "text-generation-inference",
    "eval-results",
    "gguf",
    "safetensors",
    "transformers",
    "imatrix",
    "conversational",
];

/// Estado de una fuente de datos del proveedor.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceStatus {
    Ok,
    /// El fichero no existe (404) o no trae los campos buscados.
    Missing,
    /// El repositorio está restringido (401/403).
    Restricted,
}

/// De qué repositorio sale un bloque de la ficha.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SheetSource {
    Base,
    Gguf,
}

/// De dónde sale el contexto máximo mostrado.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ContextSource {
    GgufMetadata,
    Config,
}

/// Resultado de pedir un fichero o una info al proveedor.
#[derive(Debug, Clone, PartialEq)]
pub enum Fetched<T> {
    Found(T),
    Missing,
    Restricted,
}

impl<T> Fetched<T> {
    fn found(&self) -> Option<&T> {
        match self {
            Fetched::Found(value) => Some(value),
            Fetched::Missing | Fetched::Restricted => None,
        }
    }
}

/// Datos de entrada de la ficha.
///
/// Qué debe poner quien los descarga en `readme`, `config` y `generation`:
/// - base `Found`: los ficheros del base;
/// - sin base (`None`) o base `Missing` (404): los ficheros del repo GGUF;
/// - base `Restricted` (401/403): da igual, se ignoran (usa `Fetched::Missing`).
///
/// `gguf_config` y `gguf_generation` son el respaldo del repo GGUF y solo se
/// rellenan si hacen falta. Los ficheros llegan ya parseados: un JSON truncado o
/// sin campos útiles es `Missing`.
#[derive(Debug, Clone, PartialEq)]
pub struct SheetInputs {
    pub gguf: ModelInfo,
    pub base: Option<Fetched<ModelInfo>>,
    pub readme: Fetched<String>,
    pub config: Fetched<ArchitectureInfo>,
    pub generation: Fetched<GenerationDefaults>,
    pub gguf_config: Option<Fetched<ArchitectureInfo>>,
    pub gguf_generation: Option<Fetched<GenerationDefaults>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TrainingSheet {
    pub status: SourceStatus,
    pub source: SheetSource,
    pub summary: Option<String>,
    pub sections: Vec<CardSection>,
    pub task: Option<String>,
    pub params_total: Option<u64>,
    pub languages: Vec<String>,
    pub datasets: Vec<String>,
    pub architecture: ArchitectureInfo,
    pub architecture_status: SourceStatus,
    pub architecture_source: SheetSource,
    /// Arquitectura de los metadatos GGUF, para cuando no hay `config.json`.
    pub gguf_architecture: Option<String>,
    pub context_length: Option<u64>,
    pub context_source: Option<ContextSource>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SettingsSheet {
    pub status: SourceStatus,
    pub source: SheetSource,
    pub values: Option<GenerationDefaults>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProviderSheet {
    pub status: SourceStatus,
    pub source: SheetSource,
    pub provider: Option<String>,
    pub license: Option<String>,
    /// Nombre de la licencia cuando `license` es `other`.
    pub license_name: Option<String>,
    /// Token de fin de secuencia declarado por el GGUF.
    pub eos_token: Option<String>,
    pub gated: Gated,
    pub tags: Vec<String>,
    pub chat_template_included: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TechSheet {
    /// Modelo base declarado por el repo GGUF, si lo hay.
    pub base_repo: Option<String>,
    /// Quien publica el GGUF (autor del repo GGUF).
    pub quantizer: Option<String>,
    pub training: TrainingSheet,
    pub settings: SettingsSheet,
    pub provider: ProviderSheet,
}

impl TechSheet {
    pub fn has_restricted_source(&self) -> bool {
        [
            self.provider.status,
            self.training.status,
            self.training.architecture_status,
            self.settings.status,
        ]
        .contains(&SourceStatus::Restricted)
    }
}

/// Monta la ficha aplicando las prioridades de la fuente de cada bloque.
pub fn build_sheet(inputs: SheetInputs) -> TechSheet {
    let files = primary_files(&inputs);
    TechSheet {
        base_repo: declared_base_repo(&inputs),
        quantizer: inputs.gguf.author.clone(),
        training: training_sheet(&inputs, &files),
        settings: settings_sheet(&inputs, &files),
        provider: provider_sheet(&inputs),
    }
}

/// Ficheros del repositorio primario y de dónde salen.
struct PrimaryFiles<'a> {
    source: SheetSource,
    readme: &'a Fetched<String>,
    config: &'a Fetched<ArchitectureInfo>,
    generation: &'a Fetched<GenerationDefaults>,
}

/// Con el base restringido no se usa ningún fichero primario (ni el README del
/// GGUF): el repo existe pero no se puede leer. Con base `Missing` se actúa como
/// si no hubiera base.
fn primary_files(inputs: &SheetInputs) -> PrimaryFiles<'_> {
    match inputs.base {
        Some(Fetched::Restricted) => PrimaryFiles {
            source: SheetSource::Base,
            readme: &Fetched::Restricted,
            config: &Fetched::Restricted,
            generation: &Fetched::Restricted,
        },
        Some(Fetched::Found(_)) => PrimaryFiles {
            source: SheetSource::Base,
            readme: &inputs.readme,
            config: &inputs.config,
            generation: &inputs.generation,
        },
        Some(Fetched::Missing) | None => PrimaryFiles {
            source: SheetSource::Gguf,
            readme: &inputs.readme,
            config: &inputs.config,
            generation: &inputs.generation,
        },
    }
}

/// Un base que dio 404 equivale a no tener base.
fn declared_base_repo(inputs: &SheetInputs) -> Option<String> {
    match inputs.base {
        Some(Fetched::Found(_) | Fetched::Restricted) => inputs.gguf.base_model.clone(),
        Some(Fetched::Missing) | None => None,
    }
}

fn base_info(inputs: &SheetInputs) -> Option<&ModelInfo> {
    inputs.base.as_ref().and_then(Fetched::found)
}

fn primary_info(inputs: &SheetInputs) -> &ModelInfo {
    base_info(inputs).unwrap_or(&inputs.gguf)
}

/// Infos que aportan datos del proveedor, por orden de prioridad.
fn info_chain(inputs: &SheetInputs) -> Vec<&ModelInfo> {
    base_info(inputs)
        .into_iter()
        .chain(std::iter::once(&inputs.gguf))
        .collect()
}

fn first_some<T>(chain: &[&ModelInfo], pick: impl Fn(&ModelInfo) -> Option<T>) -> Option<T> {
    chain.iter().find_map(|info| pick(info))
}

fn first_non_empty(chain: &[&ModelInfo], pick: impl Fn(&ModelInfo) -> &Vec<String>) -> Vec<String> {
    chain
        .iter()
        .map(|info| pick(info))
        .find(|items| !items.is_empty())
        .cloned()
        .unwrap_or_default()
}

/// Primera fuente con dato; si ninguna lo tiene, `Restricted` si alguna lo
/// estaba y `Missing` si no. Sin dato, la fuente es la de mayor prioridad.
struct Picked<'a, T> {
    status: SourceStatus,
    source: SheetSource,
    value: Option<&'a T>,
}

fn pick_first<'a, T>(candidates: &[(Option<&'a Fetched<T>>, SheetSource)]) -> Picked<'a, T> {
    let present: Vec<(&Fetched<T>, SheetSource)> = candidates
        .iter()
        .filter_map(|(fetched, source)| fetched.map(|fetched| (fetched, *source)))
        .collect();
    if let Some((value, source)) = present
        .iter()
        .find_map(|(fetched, source)| fetched.found().map(|value| (value, *source)))
    {
        return Picked {
            status: SourceStatus::Ok,
            source,
            value: Some(value),
        };
    }
    let restricted = present
        .iter()
        .any(|(fetched, _)| matches!(fetched, Fetched::Restricted));
    Picked {
        status: if restricted {
            SourceStatus::Restricted
        } else {
            SourceStatus::Missing
        },
        source: candidates
            .first()
            .map_or(SheetSource::Gguf, |(_, source)| *source),
        value: None,
    }
}

fn training_sheet(inputs: &SheetInputs, files: &PrimaryFiles<'_>) -> TrainingSheet {
    let chain = info_chain(inputs);
    let readme = pick_first(&[(Some(files.readme), files.source)]);
    let summary = readme.value.and_then(|text| card_summary(text));
    let sections = readme
        .value
        .map(|text| card_sections(text))
        .unwrap_or_default();
    let has_text = summary.is_some() || !sections.is_empty();
    let architecture = pick_first(&[
        (Some(files.config), files.source),
        (inputs.gguf_config.as_ref(), SheetSource::Gguf),
    ]);
    let (context_length, context_source) = context(inputs, architecture.value);
    TrainingSheet {
        status: if has_text {
            SourceStatus::Ok
        } else if readme.status == SourceStatus::Ok {
            SourceStatus::Missing
        } else {
            readme.status
        },
        source: readme.source,
        summary,
        sections,
        task: first_some(&chain, |info| info.pipeline_tag.clone()),
        params_total: first_some(&chain, |info| info.params_total),
        languages: first_non_empty(&chain, |info| &info.languages),
        datasets: first_non_empty(&chain, |info| &info.datasets),
        architecture: architecture.value.cloned().unwrap_or_default(),
        architecture_status: architecture.status,
        architecture_source: architecture.source,
        gguf_architecture: inputs
            .gguf
            .gguf
            .as_ref()
            .and_then(|gguf| gguf.architecture.clone()),
        context_length,
        context_source,
    }
}

fn context(
    inputs: &SheetInputs,
    architecture: Option<&ArchitectureInfo>,
) -> (Option<u64>, Option<ContextSource>) {
    let from_gguf = inputs
        .gguf
        .gguf
        .as_ref()
        .and_then(|gguf| gguf.context_length);
    match (
        from_gguf,
        architecture.and_then(|arch| arch.max_position_embeddings),
    ) {
        (Some(length), _) => (Some(length), Some(ContextSource::GgufMetadata)),
        (None, Some(length)) => (Some(length), Some(ContextSource::Config)),
        (None, None) => (None, None),
    }
}

fn settings_sheet(inputs: &SheetInputs, files: &PrimaryFiles<'_>) -> SettingsSheet {
    let picked = pick_first(&[
        (Some(files.generation), files.source),
        (inputs.gguf_generation.as_ref(), SheetSource::Gguf),
    ]);
    SettingsSheet {
        status: picked.status,
        source: picked.source,
        values: picked.value.cloned(),
    }
}

fn provider_sheet(inputs: &SheetInputs) -> ProviderSheet {
    let chain = info_chain(inputs);
    let (status, source) = provider_origin(inputs);
    ProviderSheet {
        status,
        source,
        provider: first_some(&chain, |info| info.author.clone()),
        license: first_some(&chain, |info| info.license.clone()),
        license_name: license_name(&chain),
        eos_token: inputs
            .gguf
            .gguf
            .as_ref()
            .and_then(|gguf| gguf.eos_token.clone()),
        gated: primary_info(inputs).gated,
        tags: first_non_empty_tags(&chain),
        chat_template_included: inputs
            .gguf
            .gguf
            .as_ref()
            .is_some_and(|gguf| gguf.has_chat_template),
    }
}

/// El nombre solo describe a la licencia de su propia fuente, no a la de otra.
fn license_name(chain: &[&ModelInfo]) -> Option<String> {
    chain
        .iter()
        .find(|info| info.license.is_some())
        .and_then(|info| info.license_name.clone())
}

/// Sin base (o con base 404), el propio repo GGUF es el proveedor y su estado es `Ok`.
fn provider_origin(inputs: &SheetInputs) -> (SourceStatus, SheetSource) {
    match &inputs.base {
        Some(Fetched::Found(_)) => (SourceStatus::Ok, SheetSource::Base),
        Some(Fetched::Restricted) => (SourceStatus::Restricted, SheetSource::Gguf),
        Some(Fetched::Missing) | None => (SourceStatus::Ok, SheetSource::Gguf),
    }
}

fn is_displayable_tag(tag: &str) -> bool {
    !EXCLUDED_TAG_PREFIXES
        .iter()
        .any(|prefix| tag.starts_with(prefix))
        && !EXCLUDED_TAGS.contains(&tag)
}

/// Etiquetas ya filtradas del primer repo que conserve alguna.
fn first_non_empty_tags(chain: &[&ModelInfo]) -> Vec<String> {
    chain
        .iter()
        .map(|info| display_tags(&info.tags))
        .find(|tags| !tags.is_empty())
        .unwrap_or_default()
}

fn display_tags(tags: &[String]) -> Vec<String> {
    tags.iter()
        .filter(|tag| is_displayable_tag(tag))
        .take(MAX_TAGS)
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn info(value: serde_json::Value) -> ModelInfo {
        let mut base = json!({
            "id": "unsloth/Qwen3-GGUF", "gated": false, "downloads": 1, "likes": 1
        });
        base.as_object_mut()
            .unwrap()
            .extend(value.as_object().unwrap().clone());
        serde_json::from_value(base).unwrap()
    }

    fn gguf_info() -> ModelInfo {
        info(json!({
            "author": "unsloth",
            "cardData": {"base_model": "Qwen/Qwen3"},
            "gguf": {"architecture": "qwen35", "context_length": 262144}
        }))
    }

    fn base_model() -> ModelInfo {
        info(json!({
            "id": "Qwen/Qwen3", "author": "Qwen", "pipeline_tag": "text-generation",
            "cardData": {"license": "apache-2.0", "language": ["en"], "datasets": ["d1"]},
            "safetensors": {"total": 8000000000u64},
            "tags": ["code", "math"]
        }))
    }

    fn readme() -> Fetched<String> {
        Fetched::Found(
            "# Qwen3\n\nQwen3 es una familia de modelos de lenguaje de uso general.\n\n## Limitations\n\nPuede equivocarse.\n"
                .to_owned(),
        )
    }

    fn arch(max_position: u64) -> ArchitectureInfo {
        ArchitectureInfo {
            max_position_embeddings: Some(max_position),
            num_hidden_layers: Some(36),
            ..ArchitectureInfo::default()
        }
    }

    fn temperature(value: f64) -> GenerationDefaults {
        GenerationDefaults {
            temperature: Some(value),
            ..GenerationDefaults::default()
        }
    }

    fn inputs() -> SheetInputs {
        SheetInputs {
            gguf: gguf_info(),
            base: Some(Fetched::Found(base_model())),
            readme: readme(),
            config: Fetched::Found(arch(32768)),
            generation: Fetched::Found(temperature(0.7)),
            gguf_config: None,
            gguf_generation: None,
        }
    }

    #[test]
    fn ficha_completa_con_base() {
        let sheet = build_sheet(inputs());
        assert_eq!(sheet.provider.provider.as_deref(), Some("Qwen"));
        assert_eq!(sheet.quantizer.as_deref(), Some("unsloth"));
        assert_eq!(sheet.base_repo.as_deref(), Some("Qwen/Qwen3"));
        assert_eq!(sheet.settings.source, SheetSource::Base);
        assert_eq!(sheet.settings.values, Some(temperature(0.7)));
        assert!(sheet.training.summary.is_some());
        assert!(!sheet.training.sections.is_empty());
        assert_eq!(sheet.training.task.as_deref(), Some("text-generation"));
        assert_eq!(sheet.training.params_total, Some(8_000_000_000));
        assert_eq!(sheet.training.architecture.num_hidden_layers, Some(36));
        for status in [
            sheet.training.status,
            sheet.settings.status,
            sheet.provider.status,
        ] {
            assert_eq!(status, SourceStatus::Ok);
        }
    }

    #[test]
    fn ficha_sin_base_usa_gguf() {
        let mut data = inputs();
        data.gguf = info(json!({"author": "bartowski"}));
        data.base = None;
        let sheet = build_sheet(data);
        assert_eq!(sheet.base_repo, None);
        assert_eq!(sheet.provider.provider.as_deref(), Some("bartowski"));
        assert_eq!(sheet.provider.source, SheetSource::Gguf);
        assert_eq!(sheet.provider.status, SourceStatus::Ok);
        assert_eq!(sheet.settings.source, SheetSource::Gguf);
        assert_eq!(sheet.training.source, SheetSource::Gguf);
    }

    #[test]
    fn ficha_base_restringido() {
        let mut data = inputs();
        data.base = Some(Fetched::Restricted);
        data.generation = Fetched::Missing;
        data.gguf_generation = Some(Fetched::Found(temperature(0.5)));
        let sheet = build_sheet(data);
        assert_eq!(sheet.provider.status, SourceStatus::Restricted);
        assert_eq!(sheet.settings.status, SourceStatus::Ok);
        assert_eq!(sheet.settings.source, SheetSource::Gguf);
        assert_eq!(sheet.settings.values, Some(temperature(0.5)));
    }

    #[test]
    fn ficha_ajustes_restringidos_sin_respaldo() {
        let mut data = inputs();
        data.generation = Fetched::Restricted;
        data.gguf_generation = Some(Fetched::Missing);
        let sheet = build_sheet(data);
        assert_eq!(sheet.settings.status, SourceStatus::Restricted);
        assert_eq!(sheet.settings.values, None);
    }

    #[test]
    fn ficha_ajustes_ausentes() {
        let mut data = inputs();
        data.generation = Fetched::Missing;
        data.gguf_generation = Some(Fetched::Missing);
        let sheet = build_sheet(data);
        assert_eq!(sheet.settings.status, SourceStatus::Missing);
        assert_eq!(sheet.settings.values, None);
    }

    #[test]
    fn ficha_no_mezcla_ficheros() {
        let mut data = inputs();
        data.gguf_generation = Some(Fetched::Found(GenerationDefaults {
            top_p: Some(0.9),
            ..GenerationDefaults::default()
        }));
        let settings = build_sheet(data).settings;
        assert_eq!(settings.source, SheetSource::Base);
        let values = settings.values.unwrap();
        assert_eq!(values.temperature, Some(0.7));
        assert_eq!(values.top_p, None);
    }

    #[test]
    fn ficha_base_restringido_sin_respaldo_ajustes() {
        let mut data = inputs();
        data.base = Some(Fetched::Restricted);
        let sheet = build_sheet(data);
        assert_eq!(sheet.settings.status, SourceStatus::Restricted);
        assert_eq!(sheet.settings.values, None);
    }

    #[test]
    fn ficha_base_restringido_entrenamiento() {
        let mut data = inputs();
        data.base = Some(Fetched::Restricted);
        let training = build_sheet(data).training;
        assert_eq!(training.status, SourceStatus::Restricted);
        assert_eq!(training.source, SheetSource::Base);
        assert_eq!(training.summary, None);
        assert!(training.sections.is_empty());
    }

    #[test]
    fn ficha_base_restringido_arquitectura() {
        let mut data = inputs();
        data.base = Some(Fetched::Restricted);
        let without_fallback = build_sheet(data.clone()).training;
        assert_eq!(
            without_fallback.architecture_status,
            SourceStatus::Restricted
        );
        assert_eq!(
            without_fallback.gguf_architecture.as_deref(),
            Some("qwen35")
        );
        data.gguf_config = Some(Fetched::Found(arch(4096)));
        let with_fallback = build_sheet(data).training;
        assert_eq!(with_fallback.architecture_status, SourceStatus::Ok);
        assert_eq!(with_fallback.architecture_source, SheetSource::Gguf);
        assert_eq!(
            with_fallback.architecture.max_position_embeddings,
            Some(4096)
        );
    }

    #[test]
    fn ficha_base_404_como_sin_base() {
        let mut data = inputs();
        data.base = Some(Fetched::Missing);
        let sheet = build_sheet(data);
        assert_eq!(sheet.base_repo, None);
        assert_eq!(sheet.provider.status, SourceStatus::Ok);
        assert_eq!(sheet.provider.source, SheetSource::Gguf);
        assert_eq!(sheet.training.status, SourceStatus::Ok);
        assert_eq!(sheet.training.source, SheetSource::Gguf);
        assert!(sheet.training.summary.is_some());
    }

    #[test]
    fn arquitectura_desde_config_gguf() {
        let mut data = inputs();
        data.config = Fetched::Missing;
        data.gguf_config = Some(Fetched::Found(arch(4096)));
        let training = build_sheet(data).training;
        assert_eq!(training.architecture.max_position_embeddings, Some(4096));
        assert_eq!(training.architecture_status, SourceStatus::Ok);
        assert_eq!(training.architecture_source, SheetSource::Gguf);
    }

    #[test]
    fn readme_sin_texto_util_es_missing() {
        let mut data = inputs();
        data.readme = Fetched::Found("| a | b |\n".to_owned());
        let training = build_sheet(data).training;
        assert_eq!(training.status, SourceStatus::Missing);
    }

    #[test]
    fn etiquetas_del_base_si_es_found() {
        let mut data = inputs();
        data.gguf = info(json!({"tags": ["gguf-only"]}));
        assert_eq!(build_sheet(data).provider.tags, ["code", "math"]);
    }

    #[test]
    fn etiquetas_respaldo_gguf() {
        let mut data = inputs();
        data.gguf = info(json!({"tags": ["gguf-only"]}));
        data.base = Some(Fetched::Found(info(json!({
            "id": "Qwen/Qwen3", "tags": ["license:mit", "gguf"]
        }))));
        assert_eq!(build_sheet(data).provider.tags, ["gguf-only"]);
    }

    #[test]
    fn contexto_de_gguf_primero() {
        let training = build_sheet(inputs()).training;
        assert_eq!(training.context_length, Some(262144));
        assert_eq!(training.context_source, Some(ContextSource::GgufMetadata));
    }

    #[test]
    fn contexto_de_config_si_falta_gguf() {
        let mut data = inputs();
        data.gguf = info(json!({"author": "unsloth"}));
        let training = build_sheet(data).training;
        assert_eq!(training.context_length, Some(32768));
        assert_eq!(training.context_source, Some(ContextSource::Config));
    }

    #[test]
    fn arquitectura_respaldo_gguf() {
        let mut data = inputs();
        data.config = Fetched::Missing;
        let training = build_sheet(data).training;
        assert!(training.architecture.architectures.is_empty());
        assert_eq!(training.architecture_status, SourceStatus::Missing);
        assert_eq!(training.gguf_architecture.as_deref(), Some("qwen35"));
    }

    #[test]
    fn plantilla_incluida() {
        let mut data = inputs();
        data.gguf = info(json!({"gguf": {"chat_template": "{{ x }}"}}));
        assert!(build_sheet(data).provider.chat_template_included);
        assert!(!build_sheet(inputs()).provider.chat_template_included);
    }

    #[test]
    fn licencia_del_base_primero() {
        let mut data = inputs();
        data.gguf = info(json!({"cardData": {"license": "mit"}}));
        assert_eq!(
            build_sheet(data).provider.license.as_deref(),
            Some("apache-2.0")
        );
    }

    #[test]
    fn nombre_de_licencia_de_la_misma_fuente_que_la_licencia() {
        let mut data = inputs();
        data.gguf =
            info(json!({"cardData": {"license": "other", "license_name": "qwen-research"}}));
        data.base = Some(Fetched::Found(info(
            json!({"id": "Qwen/Qwen3", "cardData": {"license": "other"}}),
        )));
        let provider = build_sheet(data).provider;
        assert_eq!(provider.license.as_deref(), Some("other"));
        assert_eq!(provider.license_name, None);
    }

    #[test]
    fn nombre_de_licencia_presente() {
        let mut data = inputs();
        data.base = Some(Fetched::Found(info(json!({
            "id": "Qwen/Qwen3",
            "cardData": {"license": "other", "license_name": "qwen-research"}
        }))));
        let provider = build_sheet(data).provider;
        assert_eq!(provider.license_name.as_deref(), Some("qwen-research"));
    }

    #[test]
    fn token_de_fin_del_gguf() {
        let mut data = inputs();
        data.gguf = info(json!({"gguf": {"eos_token": "<|im_end|>"}}));
        assert_eq!(
            build_sheet(data).provider.eos_token.as_deref(),
            Some("<|im_end|>")
        );
        assert_eq!(build_sheet(inputs()).provider.eos_token, None);
    }

    #[test]
    fn acceso_del_base_primero() {
        let mut data = inputs();
        data.base = Some(Fetched::Found(info(
            json!({"id": "Qwen/Qwen3", "gated": "manual"}),
        )));
        assert_eq!(build_sheet(data).provider.gated, Gated::Manual);
    }

    #[test]
    fn licencia_respaldo_gguf() {
        let mut data = inputs();
        data.gguf = info(json!({"cardData": {"license": "mit"}}));
        data.base = Some(Fetched::Found(info(json!({"id": "Qwen/Qwen3"}))));
        assert_eq!(build_sheet(data).provider.license.as_deref(), Some("mit"));
    }

    #[test]
    fn etiquetas_filtradas() {
        let tags = [
            "base_model:x",
            "license:mit",
            "code",
            "region:us",
            "math",
            "gguf",
        ]
        .map(str::to_owned);
        assert_eq!(display_tags(&tags), ["code", "math"]);
    }

    #[test]
    fn etiquetas_max_12() {
        let tags: Vec<String> = (0..20).map(|n| format!("tag{n}")).collect();
        let shown = display_tags(&tags);
        assert_eq!(shown.len(), 12);
        assert_eq!(shown, tags[..12]);
    }

    #[test]
    fn readme_ausente() {
        let mut data = inputs();
        data.readme = Fetched::Missing;
        let training = build_sheet(data).training;
        assert_eq!(training.summary, None);
        assert!(training.sections.is_empty());
        assert_eq!(training.status, SourceStatus::Missing);
    }
}
