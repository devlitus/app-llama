//! Tipos de dominio de las respuestas de la API de Hugging Face.
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

use super::url::RepoId;

/// Acceso restringido de un repositorio: HF publica `false`, `"auto"` o `"manual"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Gated {
    Open,
    Auto,
    Manual,
}

impl<'de> Deserialize<'de> for Gated {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Raw {
            Flag(bool),
            Mode(String),
        }
        match Raw::deserialize(deserializer)? {
            Raw::Flag(false) => Ok(Gated::Open),
            Raw::Mode(mode) if mode == "auto" => Ok(Gated::Auto),
            Raw::Mode(mode) if mode == "manual" => Ok(Gated::Manual),
            Raw::Flag(true) | Raw::Mode(_) => {
                Err(serde::de::Error::custom("valor de `gated` desconocido"))
            }
        }
    }
}

/// Metadatos GGUF que HF publica tanto en el listado como en la ficha.
///
/// La plantilla de chat no se guarda ni se serializa: solo importa saber si existe.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "RawGgufInfo")]
pub struct GgufInfo {
    pub total: Option<u64>,
    pub architecture: Option<String>,
    pub context_length: Option<u64>,
    pub has_chat_template: bool,
    pub eos_token: Option<String>,
}

#[derive(Deserialize)]
struct RawGgufInfo {
    total: Option<u64>,
    architecture: Option<String>,
    context_length: Option<u64>,
    chat_template: Option<Value>,
    eos_token: Option<String>,
}

/// HF publica la plantilla como texto o, en algunos tokenizers, como lista de
/// objetos `{name, template}`; cualquier otro tipo cuenta como ausente.
fn has_template(field: Option<Value>) -> bool {
    match field {
        Some(Value::String(template)) => !template.is_empty(),
        Some(Value::Array(entries)) => entries.iter().any(|entry| {
            text_of(entry.get("template").cloned()).is_some_and(|template| !template.is_empty())
        }),
        _ => false,
    }
}

impl From<RawGgufInfo> for GgufInfo {
    fn from(raw: RawGgufInfo) -> Self {
        GgufInfo {
            total: raw.total,
            architecture: raw.architecture,
            context_length: raw.context_length,
            has_chat_template: has_template(raw.chat_template),
            eos_token: raw.eos_token,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelSummary {
    pub id: String,
    pub downloads: u64,
    pub likes: u64,
    pub gated: Gated,
    #[serde(rename(deserialize = "lastModified"))]
    pub last_modified: Option<String>,
    pub pipeline_tag: Option<String>,
    pub gguf: Option<GgufInfo>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "RawModelInfo")]
pub struct ModelInfo {
    pub id: String,
    pub gated: Gated,
    pub downloads: u64,
    pub likes: u64,
    pub gguf: Option<GgufInfo>,
    pub license: Option<String>,
    /// Nombre de la licencia cuando `license` es `other`.
    pub license_name: Option<String>,
    /// Commit actual de la rama principal, si HF lo publica.
    pub sha: Option<String>,
    pub author: Option<String>,
    /// Repositorio del que se cuantizó este GGUF, si es válido y distinto del propio.
    pub base_model: Option<String>,
    pub pipeline_tag: Option<String>,
    pub datasets: Vec<String>,
    pub languages: Vec<String>,
    pub tags: Vec<String>,
    /// Parámetros totales según `safetensors`.
    pub params_total: Option<u64>,
}

/// `cardData` lo escriben terceros: un campo con tipo inesperado se descarta
/// en vez de invalidar todo el detalle.
fn text_of(field: Option<Value>) -> Option<String> {
    match field {
        Some(Value::String(text)) => Some(text),
        _ => None,
    }
}

/// HF publica algunos campos de la ficha como texto o como lista de textos.
fn list_of(field: Option<Value>) -> Vec<String> {
    match field {
        Some(Value::String(text)) => vec![text],
        Some(Value::Array(items)) => items
            .into_iter()
            .filter_map(|item| text_of(Some(item)))
            .collect(),
        _ => Vec::new(),
    }
}

#[derive(Deserialize)]
struct RawModelInfo {
    id: String,
    gated: Gated,
    downloads: u64,
    likes: u64,
    gguf: Option<GgufInfo>,
    #[serde(rename = "cardData")]
    card_data: Option<RawCardData>,
    sha: Option<String>,
    author: Option<String>,
    #[serde(rename = "baseModels")]
    base_models: Option<RawBaseModels>,
    pipeline_tag: Option<String>,
    tags: Option<Value>,
    safetensors: Option<RawSafetensors>,
}

#[derive(Default, Deserialize)]
struct RawCardData {
    license: Option<Value>,
    license_name: Option<Value>,
    base_model: Option<Value>,
    datasets: Option<Value>,
    language: Option<Value>,
}

#[derive(Deserialize)]
struct RawBaseModels {
    #[serde(default)]
    models: Vec<RawBaseModel>,
}

#[derive(Deserialize)]
struct RawBaseModel {
    id: String,
}

#[derive(Deserialize)]
struct RawSafetensors {
    total: Option<u64>,
}

/// Primer candidato que sea un `RepoId` válido y no el propio repositorio.
fn pick_base_model(id: &str, candidates: Vec<String>) -> Option<String> {
    candidates
        .into_iter()
        .next()
        .filter(|candidate| !candidate.eq_ignore_ascii_case(id) && RepoId::parse(candidate).is_ok())
}

impl From<RawModelInfo> for ModelInfo {
    fn from(raw: RawModelInfo) -> Self {
        let card = raw.card_data.unwrap_or_default();
        let from_base_models = raw
            .base_models
            .into_iter()
            .flat_map(|base| base.models)
            .map(|model| model.id)
            .collect();
        let from_card = list_of(card.base_model);
        let base_model = pick_base_model(&raw.id, from_base_models)
            .or_else(|| pick_base_model(&raw.id, from_card));
        ModelInfo {
            id: raw.id,
            gated: raw.gated,
            downloads: raw.downloads,
            likes: raw.likes,
            gguf: raw.gguf,
            license: text_of(card.license),
            license_name: text_of(card.license_name),
            sha: raw.sha,
            author: raw.author,
            base_model,
            pipeline_tag: raw.pipeline_tag,
            datasets: list_of(card.datasets),
            languages: list_of(card.language),
            tags: list_of(raw.tags),
            params_total: raw.safetensors.and_then(|safetensors| safetensors.total),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TreeEntryKind {
    File,
    Directory,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct LfsInfo {
    pub oid: String,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct TreeEntry {
    #[serde(rename = "type")]
    pub kind: TreeEntryKind,
    pub path: String,
    pub size: u64,
    pub lfs: Option<LfsInfo>,
}

/// Usuario autenticado; `role` es el rol del token de acceso, si lo hay.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "RawWhoAmI")]
pub struct WhoAmI {
    pub name: String,
    pub role: Option<String>,
}

#[derive(Deserialize)]
struct RawWhoAmI {
    name: String,
    auth: Option<RawAuth>,
}

#[derive(Deserialize)]
struct RawAuth {
    #[serde(rename = "accessToken")]
    access_token: Option<RawAccessToken>,
}

#[derive(Deserialize)]
struct RawAccessToken {
    role: Option<String>,
}

impl From<RawWhoAmI> for WhoAmI {
    fn from(raw: RawWhoAmI) -> Self {
        WhoAmI {
            name: raw.name,
            role: raw
                .auth
                .and_then(|auth| auth.access_token)
                .and_then(|token| token.role),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    const SEARCH_PAGE: &str = include_str!("../../fixtures/hf/search_page.json");
    const INFO_GGUF: &str = include_str!("../../fixtures/hf/model_info_gguf.json");
    const INFO_NO_GGUF: &str = include_str!("../../fixtures/hf/model_info_no_gguf.json");
    const INFO_GATED: &str = include_str!("../../fixtures/hf/model_info_gated_manual.json");
    const TREE: &str = include_str!("../../fixtures/hf/tree_unsloth.json");
    const WHOAMI: &str = include_str!("../../fixtures/hf/whoami.json");

    fn search_items() -> Vec<ModelSummary> {
        serde_json::from_str(SEARCH_PAGE).unwrap()
    }

    fn first_search_item_json() -> Value {
        let page: Vec<Value> = serde_json::from_str(SEARCH_PAGE).unwrap();
        page[0].clone()
    }

    #[test]
    fn parse_search_page() {
        let items = search_items();
        assert_eq!(items.len(), 3);
        let first = &items[0];
        assert_eq!(first.id, "bartowski/Meta-Llama-3.1-8B-Instruct-GGUF");
        assert_eq!(first.downloads, 371263);
        assert_eq!(first.likes, 437);
        let gguf = first.gguf.as_ref().unwrap();
        assert_eq!(gguf.total, Some(8030261312));
        assert_eq!(gguf.context_length, Some(131072));
        assert!(first.last_modified.is_some());
    }

    #[test]
    fn parse_search_missing_pipeline_tag() {
        let mut item = first_search_item_json();
        item.as_object_mut().unwrap().remove("pipeline_tag");
        let parsed: ModelSummary = serde_json::from_value(item).unwrap();
        assert_eq!(parsed.pipeline_tag, None);
    }

    #[test]
    fn parse_search_item_without_gguf() {
        let mut item = first_search_item_json();
        item.as_object_mut().unwrap().remove("gguf");
        let parsed: ModelSummary = serde_json::from_value(item).unwrap();
        assert_eq!(parsed.gguf, None);
    }

    #[test]
    fn parse_search_gguf_without_total() {
        let mut item = first_search_item_json();
        item["gguf"] = json!({ "architecture": "llama" });
        let parsed: ModelSummary = serde_json::from_value(item).unwrap();
        assert_eq!(parsed.gguf.unwrap().total, None);
    }

    #[test]
    fn parse_gated_false() {
        assert_eq!(serde_json::from_str::<Gated>("false").unwrap(), Gated::Open);
    }

    #[test]
    fn parse_gated_auto() {
        assert_eq!(
            serde_json::from_str::<Gated>("\"auto\"").unwrap(),
            Gated::Auto
        );
    }

    #[test]
    fn parse_gated_manual() {
        let info: ModelInfo = serde_json::from_str(INFO_GATED).unwrap();
        assert_eq!(info.gated, Gated::Manual);
    }

    #[test]
    fn parse_gated_unknown_value_fails() {
        assert!(serde_json::from_str::<Gated>("\"other\"").is_err());
        assert!(serde_json::from_str::<Gated>("true").is_err());
    }

    #[test]
    fn parse_model_info_with_gguf() {
        let info: ModelInfo = serde_json::from_str(INFO_GGUF).unwrap();
        let gguf = info.gguf.unwrap();
        assert_eq!(gguf.total, Some(27320697856));
        assert_eq!(gguf.architecture.as_deref(), Some("qwen35"));
        assert!(gguf.context_length.unwrap() >= 8192);
        assert_eq!(info.license.as_deref(), Some("apache-2.0"));
    }

    #[test]
    fn parse_model_info_con_sha() {
        let mut value: Value = serde_json::from_str(INFO_GGUF).unwrap();
        value["sha"] = json!("9217f5db79a29953eb74d5343926648285ec7e67");
        let info: ModelInfo = serde_json::from_value(value).unwrap();
        assert_eq!(
            info.sha.as_deref(),
            Some("9217f5db79a29953eb74d5343926648285ec7e67")
        );
    }

    #[test]
    fn parse_model_info_sin_sha() {
        let info: ModelInfo = serde_json::from_str(INFO_GGUF).unwrap();
        assert_eq!(info.sha, None);
    }

    #[test]
    fn parse_model_info_without_gguf() {
        let info: ModelInfo = serde_json::from_str(INFO_NO_GGUF).unwrap();
        assert_eq!(info.gguf, None);
    }

    #[test]
    fn parse_tree_entries() {
        let entries: Vec<TreeEntry> = serde_json::from_str(TREE).unwrap();
        assert_eq!(entries.len(), 13);
        let bf16 = entries.iter().find(|e| e.path == "BF16").unwrap();
        assert_eq!(bf16.kind, TreeEntryKind::Directory);
        let q4 = entries
            .iter()
            .find(|e| e.path == "Qwen3.8-27B-Q4_0.gguf")
            .unwrap();
        assert_eq!(q4.kind, TreeEntryKind::File);
        let lfs = q4.lfs.as_ref().unwrap();
        assert_eq!(lfs.oid.len(), 64);
        assert!(lfs.oid.chars().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(lfs.size, 16_056_478_688);
    }

    #[test]
    fn parse_tree_non_lfs_file() {
        let entries: Vec<TreeEntry> = serde_json::from_str(TREE).unwrap();
        let config = entries.iter().find(|e| e.path == "config.json").unwrap();
        assert_eq!(config.lfs, None);
        assert_eq!(config.size, 3760);
    }

    #[test]
    fn parse_whoami() {
        let who: WhoAmI = serde_json::from_str(WHOAMI).unwrap();
        assert_eq!(who.name, "ejemplo");
        assert_eq!(who.role.as_deref(), Some("read"));
    }

    #[test]
    fn parse_whoami_without_access_token() {
        let who: WhoAmI =
            serde_json::from_value(json!({ "name": "ejemplo", "auth": { "type": "oauth" } }))
                .unwrap();
        assert_eq!(who.role, None);
    }

    const INFO_BASE: &str = include_str!("../../fixtures/hf/model_info_base.json");

    fn info_with(patch: Value) -> ModelInfo {
        let mut value: Value = serde_json::from_str(INFO_GGUF).unwrap();
        let object = value.as_object_mut().unwrap();
        object.remove("baseModels");
        object.remove("cardData");
        for (key, field) in patch.as_object().unwrap() {
            object.insert(key.clone(), field.clone());
        }
        serde_json::from_value(value).unwrap()
    }

    fn gguf_with(patch: Value) -> GgufInfo {
        let mut value = json!({ "total": 1, "architecture": "llama" });
        for (key, field) in patch.as_object().unwrap() {
            value[key] = field.clone();
        }
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn base_model_desde_base_models() {
        let info: ModelInfo = serde_json::from_str(INFO_GGUF).unwrap();
        assert_eq!(info.base_model.as_deref(), Some("Qwen/Qwen3.8-27B"));
    }

    #[test]
    fn base_model_desde_card_data_texto() {
        let info = info_with(json!({ "cardData": { "base_model": "a/b" } }));
        assert_eq!(info.base_model.as_deref(), Some("a/b"));
    }

    #[test]
    fn base_model_desde_card_data_lista() {
        let info = info_with(json!({ "cardData": { "base_model": ["a/b", "c/d"] } }));
        assert_eq!(info.base_model.as_deref(), Some("a/b"));
    }

    #[test]
    fn base_model_invalido_se_descarta() {
        let info = info_with(json!({ "baseModels": { "models": [{ "id": "../x" }] } }));
        assert_eq!(info.base_model, None);
    }

    #[test]
    fn base_model_igual_al_repo_es_none() {
        let info = info_with(json!({
            "id": "a/b",
            "baseModels": { "models": [{ "id": "a/b" }] }
        }));
        assert_eq!(info.base_model, None);
    }

    #[test]
    fn base_model_ausente() {
        let info: ModelInfo = serde_json::from_str(INFO_NO_GGUF).unwrap();
        assert_eq!(info.base_model, None);
    }

    #[test]
    fn gguf_con_plantilla() {
        let gguf = gguf_with(json!({ "chat_template": "{{x}}" }));
        assert!(gguf.has_chat_template);
        assert!(!serde_json::to_string(&gguf).unwrap().contains("{{x}}"));
    }

    #[test]
    fn gguf_sin_plantilla() {
        assert!(!gguf_with(json!({})).has_chat_template);
    }

    #[test]
    fn gguf_plantilla_vacia() {
        assert!(!gguf_with(json!({ "chat_template": "" })).has_chat_template);
    }

    #[test]
    fn gguf_token_de_fin() {
        let gguf = gguf_with(json!({ "eos_token": "<|im_end|>" }));
        assert_eq!(gguf.eos_token.as_deref(), Some("<|im_end|>"));
    }

    #[test]
    fn info_base_campos_de_card() {
        let info: ModelInfo = serde_json::from_str(INFO_BASE).unwrap();
        assert_eq!(info.author.as_deref(), Some("Qwen"));
        assert_eq!(info.pipeline_tag.as_deref(), Some("image-text-to-text"));
        assert_eq!(info.params_total, Some(27_781_427_952));
        assert_eq!(info.license.as_deref(), Some("apache-2.0"));
        assert!(info.tags.iter().any(|tag| tag == "conversational"));
    }

    #[test]
    fn card_data_listas_o_texto() {
        let info = info_with(json!({
            "cardData": { "datasets": "x", "language": ["en", "es"] }
        }));
        assert_eq!(info.datasets, ["x"]);
        assert_eq!(info.languages, ["en", "es"]);
    }

    #[test]
    fn licencia_other_con_nombre() {
        let info = info_with(json!({
            "cardData": { "license": "other", "license_name": "qwen-research" }
        }));
        assert_eq!(info.license_name.as_deref(), Some("qwen-research"));
    }

    #[test]
    fn base_model_igual_al_repo_con_otra_capitalizacion_es_none() {
        let info = info_with(json!({
            "id": "Qwen/Qwen3",
            "baseModels": { "models": [{ "id": "qwen/QWEN3" }] }
        }));
        assert_eq!(info.base_model, None);
    }

    #[test]
    fn card_data_base_model_con_tipo_inesperado_se_descarta() {
        for base_model in [json!(5), json!([1, 2]), json!({ "a": "b" })] {
            let info = info_with(json!({ "cardData": { "base_model": base_model } }));
            assert_eq!(info.base_model, None);
        }
    }

    #[test]
    fn card_data_datasets_con_tipo_inesperado_se_descarta() {
        for datasets in [json!(5), json!({ "a": "b" }), json!([1, { "a": 1 }])] {
            let info = info_with(json!({ "cardData": { "datasets": datasets } }));
            assert!(info.datasets.is_empty());
        }
    }

    #[test]
    fn card_data_language_con_tipo_inesperado_se_descarta() {
        for language in [json!(5), json!({ "a": "b" }), json!([1, null])] {
            let info = info_with(json!({ "cardData": { "language": language } }));
            assert!(info.languages.is_empty());
        }
    }

    #[test]
    fn card_data_lista_mixta_conserva_los_textos() {
        let info = info_with(json!({ "cardData": { "language": ["en", 3, "es"] } }));
        assert_eq!(info.languages, ["en", "es"]);
    }

    #[test]
    fn card_data_license_name_con_tipo_inesperado_se_descarta() {
        let info = info_with(json!({
            "cardData": { "license": "other", "license_name": ["a"] }
        }));
        assert_eq!(info.license_name, None);
        assert_eq!(info.license.as_deref(), Some("other"));
    }

    #[test]
    fn card_data_license_con_tipo_inesperado_conserva_el_resto() {
        for license in [json!(["mit"]), json!(5)] {
            let info = info_with(json!({
                "id": "a/b",
                "cardData": { "license": license, "language": ["en"] }
            }));
            assert_eq!(info.license, None);
            assert_eq!(info.id, "a/b");
            assert_eq!(info.languages, ["en"]);
        }
    }

    #[test]
    fn tags_con_tipo_inesperado_se_descartan() {
        for tags in [json!(null), json!(5), json!({ "a": "b" })] {
            let info = info_with(json!({ "tags": tags }));
            assert!(info.tags.is_empty());
        }
        let info = info_with(json!({ "tags": ["a", 3, "b"] }));
        assert_eq!(info.tags, ["a", "b"]);
    }

    #[test]
    fn gguf_plantilla_con_tipo_inesperado_es_ausente() {
        for template in [
            json!(null),
            json!(5),
            json!({ "a": "b" }),
            json!([1, "x"]),
            json!([]),
        ] {
            let gguf = gguf_with(json!({ "chat_template": template }));
            assert!(!gguf.has_chat_template);
        }
    }

    #[test]
    fn gguf_plantilla_como_lista_de_objetos_cuenta_si_hay_texto() {
        let with_text = json!([{ "name": "default", "template": "{{x}}" }]);
        assert!(gguf_with(json!({ "chat_template": with_text })).has_chat_template);
        let empty = json!([{ "name": "default", "template": "" }, { "name": "n" }]);
        assert!(!gguf_with(json!({ "chat_template": empty })).has_chat_template);
    }

    #[test]
    fn resumen_de_busqueda_con_plantilla_rara_no_falla() {
        let mut item = first_search_item_json();
        item["gguf"] = json!({ "total": 1, "chat_template": { "a": 1 } });
        let summary: ModelSummary = serde_json::from_value(item).unwrap();
        assert!(!summary.gguf.unwrap().has_chat_template);
    }

    #[test]
    fn card_data_ausente_deja_listas_vacias() {
        let info = info_with(json!({}));
        assert!(info.datasets.is_empty() && info.languages.is_empty());
    }

    #[test]
    fn parse_ignores_unknown_fields() {
        let mut item = first_search_item_json();
        item["foo"] = json!("bar");
        assert!(serde_json::from_value::<ModelSummary>(item).is_ok());
    }
}
