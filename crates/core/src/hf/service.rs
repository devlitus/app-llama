//! Casos de uso del explorador: ficha del modelo y búsqueda, ambas con encaje.
use std::collections::HashSet;
use std::sync::{Arc, PoisonError, RwLock};

use reqwest::Url;
use serde::{Serialize, Serializer};

use crate::download::TokenProvider;

use super::client::{HfClient, SearchPage};
use super::error::HfError;
use super::files::{GgufVariant, group_gguf_files};
use super::fit::{Fit, MemoryBudget, fit, recommended};
use super::hint::{FitHint, fit_hint};
use super::listing::{HiddenCounts, fit_filter_active, partition_visible};
use super::memory::{MemoryEstimate, estimate_memory, estimation_ctx};
use super::model::{ModelInfo, ModelSummary, WhoAmI};
use super::token::{HfToken, SecretStore};
use super::url::{DEFAULT_REVISION, RepoId, SearchParams, is_valid_revision};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VariantView {
    pub variant: GgufVariant,
    pub estimate: MemoryEstimate,
    pub fit: Option<Fit>,
    pub recommended: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ModelDetail {
    pub info: ModelInfo,
    pub ctx: u32,
    pub budget: MemoryBudget,
    pub variants: Vec<VariantView>,
    /// Revisión en la que se leyó el árbol; las descargas la reutilizan.
    pub revision: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SearchItem {
    pub model: ModelSummary,
    pub hint: Option<FitHint>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SearchResults {
    pub items: Vec<SearchItem>,
    #[serde(serialize_with = "serialize_url")]
    pub next: Option<Url>,
    pub hidden: HiddenCounts,
    pub fit_filter: bool,
}

/// Cuánto recorre una búsqueda el cursor de HF para llenar la lista de visibles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SearchPolicy {
    pub target_visible: usize,
    pub max_pages: usize,
}

impl Default for SearchPolicy {
    fn default() -> Self {
        Self {
            target_visible: 20,
            max_pages: 4,
        }
    }
}

/// `reqwest::Url` no es `Serialize` sin activar el feature `serde` de `url`.
fn serialize_url<S: Serializer>(url: &Option<Url>, serializer: S) -> Result<S::Ok, S::Error> {
    match url {
        Some(url) => serializer.collect_str(url),
        None => serializer.serialize_none(),
    }
}

/// Estado del token para la sección «Hugging Face» de Ajustes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TokenStatus {
    pub present: bool,
    pub user: Option<String>,
    pub invalid: bool,
}

pub struct HfService {
    http: reqwest::Client,
    base_url: Url,
    store: Arc<dyn SecretStore + Send + Sync>,
    client: RwLock<HfClient>,
    /// Serializa «persistir + actualizar memoria» para que guardar y borrar no se crucen.
    token_write: tokio::sync::Mutex<()>,
    search_policy: SearchPolicy,
}

impl HfService {
    /// Si el almacén falla al leer, arranca sin token: un llavero roto no debe
    /// impedir abrir la app.
    pub fn new(
        http: reqwest::Client,
        base_url: Url,
        store: Box<dyn SecretStore + Send + Sync>,
    ) -> Self {
        let token = store.get().ok().flatten();
        let client = RwLock::new(HfClient::new(http.clone(), base_url.clone(), token));
        Self {
            http,
            base_url,
            store: Arc::from(store),
            client,
            token_write: tokio::sync::Mutex::new(()),
            search_policy: SearchPolicy::default(),
        }
    }

    pub fn with_search_policy(mut self, search_policy: SearchPolicy) -> Self {
        self.search_policy = search_policy;
        self
    }

    /// Valida el token con whoami y solo entonces lo guarda.
    pub async fn save_token(&self, raw: &str) -> Result<WhoAmI, HfError> {
        let token = HfToken::parse(raw)?;
        let who = self.current_client().whoami(&token).await?;
        let _write = self.token_write.lock().await;
        let stored = token.clone();
        self.with_store(move |store| store.set(&stored)).await?;
        self.replace_token(Some(token));
        Ok(who)
    }

    pub async fn delete_token(&self) -> Result<(), HfError> {
        let _write = self.token_write.lock().await;
        self.with_store(|store| store.delete()).await?;
        self.replace_token(None);
        Ok(())
    }

    /// Propaga el fallo del almacén (`HfError::Secret`): Ajustes debe mostrar que
    /// no se pudo comprobar, no un falso «Sin token». Un token rechazado (401) se
    /// marca como inválido, pero no se borra.
    pub async fn token_status(&self) -> Result<TokenStatus, HfError> {
        let Some(token) = self.with_store(|store| store.get()).await? else {
            return Ok(TokenStatus {
                present: false,
                user: None,
                invalid: false,
            });
        };
        let (user, invalid) = match self.current_client().whoami(&token).await {
            Ok(who) => (Some(who.name), false),
            Err(HfError::Unauthorized) => (None, true),
            Err(_) => (None, false),
        };
        Ok(TokenStatus {
            present: true,
            user,
            invalid,
        })
    }

    /// El llavero puede bloquear (en macOS pide permiso al usuario), así que se
    /// ejecuta fuera del hilo async.
    async fn with_store<T: Send + 'static>(
        &self,
        op: impl FnOnce(&dyn SecretStore) -> Result<T, HfError> + Send + 'static,
    ) -> Result<T, HfError> {
        let store = Arc::clone(&self.store);
        tokio::task::spawn_blocking(move || op(store.as_ref()))
            .await
            .map_err(|_| {
                HfError::Secret("la tarea del almacén terminó de forma inesperada".to_owned())
            })?
    }

    /// Clona el cliente y suelta el cerrojo antes de cualquier `await`.
    fn current_client(&self) -> HfClient {
        self.client
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// Token en memoria: nunca consulta el almacén (el llavero puede bloquear).
    fn current_token(&self) -> Option<HfToken> {
        self.client
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .token()
            .cloned()
    }

    fn replace_token(&self, token: Option<HfToken>) {
        let client = HfClient::new(self.http.clone(), self.base_url.clone(), token);
        *self.client.write().unwrap_or_else(PoisonError::into_inner) = client;
    }

    pub async fn model_detail(
        &self,
        repo: &str,
        budget: &MemoryBudget,
    ) -> Result<ModelDetail, HfError> {
        let repo = RepoId::parse(repo)?;
        let client = self.current_client();
        let info = client.model_info(&repo).await?;
        let revision = pinned_revision(&info);
        let tree = client.tree(&repo, &revision).await?;
        let ctx = estimation_ctx(info.gguf.as_ref().and_then(|gguf| gguf.context_length));
        let params_total = info.gguf.as_ref().and_then(|gguf| gguf.total);
        let variants = variant_views(group_gguf_files(&tree), params_total, ctx, budget);
        Ok(ModelDetail {
            info,
            ctx,
            budget: *budget,
            variants,
            revision,
        })
    }

    pub async fn search(
        &self,
        params: &SearchParams,
        budget: &MemoryBudget,
    ) -> Result<SearchResults, HfError> {
        let client = self.current_client();
        let first = client.search(params).await?;
        self.collect_visible(&client, first, budget).await
    }

    pub async fn search_next(
        &self,
        next: &Url,
        budget: &MemoryBudget,
    ) -> Result<SearchResults, HfError> {
        let client = self.current_client();
        let first = client.search_next(next).await?;
        self.collect_visible(&client, first, budget).await
    }

    /// Sigue el cursor dentro de la misma llamada hasta reunir el objetivo de
    /// visibles o agotar el tope de páginas; no parte una página porque el
    /// cursor es por página.
    async fn collect_visible(
        &self,
        client: &HfClient,
        first: SearchPage,
        budget: &MemoryBudget,
    ) -> Result<SearchResults, HfError> {
        let policy = self.search_policy;
        let fit_filter = fit_filter_active(budget);
        let mut items = Vec::new();
        let mut hidden = HiddenCounts::default();
        let mut seen = HashSet::new();
        let mut page = first;
        let mut pages_read = 1;
        loop {
            let fresh = page
                .items
                .into_iter()
                .filter(|model| seen.insert(model.id.clone()))
                .collect();
            let (visible, page_hidden) = partition_visible(with_hints(fresh, budget), fit_filter);
            items.extend(visible);
            hidden.add(page_hidden);
            let full = items.len() >= policy.target_visible || pages_read >= policy.max_pages;
            match page.next {
                Some(cursor) if !full => {
                    page = client.search_next(&cursor).await?;
                    pages_read += 1;
                }
                next => {
                    return Ok(SearchResults {
                        items,
                        next,
                        hidden,
                        fit_filter,
                    });
                }
            }
        }
    }
}

impl TokenProvider for HfService {
    fn token(&self) -> Option<HfToken> {
        self.current_token()
    }
}

/// Fija la ficha al commit publicado; si falta o no es válido, usa `main`.
fn pinned_revision(info: &ModelInfo) -> String {
    info.sha
        .as_deref()
        .filter(|sha| is_valid_revision(sha))
        .unwrap_or(DEFAULT_REVISION)
        .to_owned()
}

fn with_hints(items: Vec<ModelSummary>, budget: &MemoryBudget) -> Vec<SearchItem> {
    items
        .into_iter()
        .map(|model| SearchItem {
            hint: fit_hint(model.gguf.as_ref(), budget),
            model,
        })
        .collect()
}

fn variant_views(
    variants: Vec<GgufVariant>,
    params_total: Option<u64>,
    ctx: u32,
    budget: &MemoryBudget,
) -> Vec<VariantView> {
    let estimates: Vec<MemoryEstimate> = variants
        .iter()
        .map(|variant| estimate_memory(variant.total_bytes, params_total, ctx))
        .collect();
    let fits: Vec<Option<Fit>> = variants
        .iter()
        .zip(&estimates)
        .map(|(variant, estimate)| {
            variant
                .complete
                .then(|| fit(estimate.bytes, budget))
                .flatten()
        })
        .collect();
    let candidates: Vec<(&GgufVariant, Option<Fit>)> =
        variants.iter().zip(fits.iter().copied()).collect();
    let best = recommended(&candidates);
    variants
        .iter()
        .cloned()
        .zip(estimates)
        .zip(fits)
        .enumerate()
        .map(|(index, ((variant, estimate), fit))| VariantView {
            variant,
            estimate,
            fit,
            recommended: best == Some(index),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hf::test_support::closed_port_base;
    use crate::hf::token::{
        FailingStore, GatedStore, MemoryStore, PanickingStore, ThreadRecordingStore,
    };
    use crate::hf::url::SortBy;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::thread::ThreadId;
    use wiremock::matchers::{method, path, query_param, query_param_is_missing};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    const INFO_GGUF: &str = include_str!("../../fixtures/hf/model_info_gguf.json");
    const INFO_NO_GGUF: &str = include_str!("../../fixtures/hf/model_info_no_gguf.json");
    const TREE: &str = include_str!("../../fixtures/hf/tree_unsloth.json");
    const TREE_FLAT: &str = include_str!("../../fixtures/hf/tree_flat.json");
    const SEARCH_PAGE: &str = include_str!("../../fixtures/hf/search_page.json");
    const WHOAMI: &str = include_str!("../../fixtures/hf/whoami.json");
    const REPO: &str = "unsloth/Qwen3.8-27B-GGUF";

    fn budget(gpu: u64) -> MemoryBudget {
        MemoryBudget {
            gpu_bytes: Some(gpu),
            ram_bytes: Some(27_487_790_694),
            unified: false,
            usable_percent: 80,
        }
    }

    fn rtx_4090() -> MemoryBudget {
        budget(20_605_776_691)
    }

    fn rtx_4070() -> MemoryBudget {
        budget(10_302_888_345)
    }

    fn raw_token() -> String {
        format!("hf_{}", "a1B2".repeat(9))
    }

    fn token() -> HfToken {
        HfToken::parse(&raw_token()).unwrap()
    }

    fn service_with(
        server: &MockServer,
        store: impl SecretStore + Send + Sync + 'static,
    ) -> HfService {
        let base = Url::parse(&server.uri()).unwrap();
        HfService::new(reqwest::Client::new(), base, Box::new(store))
    }

    fn service_for(server: &MockServer) -> HfService {
        service_with(server, MemoryStore::default())
    }

    async fn mount_status(server: &MockServer, route: &str, status: u16, body: &str) {
        Mock::given(method("GET"))
            .and(path(route))
            .respond_with(ResponseTemplate::new(status).set_body_string(body))
            .mount(server)
            .await;
    }

    async fn mount_whoami(server: &MockServer) {
        mount_status(server, "/api/whoami-v2", 200, WHOAMI).await;
    }

    async fn mount_search_ok(server: &MockServer) {
        mount_status(server, "/api/models", 200, "[]").await;
    }

    /// Cabecera `Authorization` de la última petición a `/api/models`.
    async fn search_authorization(service: &HfService, server: &MockServer) -> Option<String> {
        service
            .search(&search_params(), &MemoryBudget::unknown())
            .await
            .unwrap();
        let requests = server.received_requests().await.unwrap();
        let last = requests
            .iter()
            .rfind(|request| request.url.path() == "/api/models")
            .unwrap();
        last.headers
            .get("authorization")
            .map(|value| value.to_str().unwrap().to_owned())
    }

    fn bearer() -> Option<String> {
        Some(format!("Bearer {}", raw_token()))
    }

    fn present_no_user(invalid: bool) -> TokenStatus {
        TokenStatus {
            present: true,
            user: None,
            invalid,
        }
    }

    async fn mount_json(server: &MockServer, route: &str, body: &str) {
        Mock::given(method("GET"))
            .and(path(route))
            .respond_with(ResponseTemplate::new(200).set_body_string(body))
            .mount(server)
            .await;
    }

    async fn detail(info: &str, tree: &str, budget: &MemoryBudget) -> ModelDetail {
        let server = MockServer::start().await;
        mount_json(&server, &format!("/api/models/{REPO}"), info).await;
        mount_json(&server, &format!("/api/models/{REPO}/tree/main"), tree).await;
        service_for(&server)
            .model_detail(REPO, budget)
            .await
            .unwrap()
    }

    const COMMIT: &str = "9217f5db79a29953eb74d5343926648285ec7e67";

    fn info_with_sha(sha: &str) -> String {
        let mut value: serde_json::Value = serde_json::from_str(INFO_GGUF).unwrap();
        value["sha"] = serde_json::json!(sha);
        value.to_string()
    }

    async fn requested_tree_paths(server: &MockServer) -> Vec<String> {
        let requests = server.received_requests().await.unwrap();
        requests
            .iter()
            .map(|request| request.url.path().to_owned())
            .filter(|path| path.contains("/tree/"))
            .collect()
    }

    #[tokio::test]
    async fn model_detail_usa_sha_del_commit() {
        let server = MockServer::start().await;
        mount_json(
            &server,
            &format!("/api/models/{REPO}"),
            &info_with_sha(COMMIT),
        )
        .await;
        mount_json(&server, &format!("/api/models/{REPO}/tree/{COMMIT}"), TREE).await;
        let detail = service_for(&server)
            .model_detail(REPO, &MemoryBudget::unknown())
            .await
            .unwrap();
        assert_eq!(detail.revision, COMMIT);
        assert_eq!(
            requested_tree_paths(&server).await,
            [format!("/api/models/{REPO}/tree/{COMMIT}")]
        );
    }

    #[tokio::test]
    async fn model_detail_sin_sha_usa_main() {
        let server = MockServer::start().await;
        mount_json(&server, &format!("/api/models/{REPO}"), INFO_GGUF).await;
        mount_json(&server, &format!("/api/models/{REPO}/tree/main"), TREE).await;
        let detail = service_for(&server)
            .model_detail(REPO, &MemoryBudget::unknown())
            .await
            .unwrap();
        assert_eq!(detail.revision, "main");
        assert_eq!(
            requested_tree_paths(&server).await,
            [format!("/api/models/{REPO}/tree/main")]
        );
    }

    #[tokio::test]
    async fn model_detail_sha_invalido_usa_main() {
        let detail = detail(&info_with_sha("../x"), TREE, &MemoryBudget::unknown()).await;
        assert_eq!(detail.revision, "main");
    }

    fn names(detail: &ModelDetail) -> Vec<&str> {
        detail
            .variants
            .iter()
            .map(|view| view.variant.name.as_str())
            .collect()
    }

    fn fits(detail: &ModelDetail) -> Vec<Option<Fit>> {
        detail.variants.iter().map(|view| view.fit).collect()
    }

    fn variant_names(detail: &ModelDetail) -> Vec<&str> {
        detail
            .variants
            .iter()
            .map(|view| view.variant.name.as_str())
            .collect()
    }

    fn recommended_names(detail: &ModelDetail) -> Vec<&str> {
        detail
            .variants
            .iter()
            .filter(|view| view.recommended)
            .map(|view| view.variant.name.as_str())
            .collect()
    }

    #[tokio::test]
    async fn model_detail_assembles_variants() {
        let detail = detail(INFO_GGUF, TREE, &MemoryBudget::unknown()).await;
        assert_eq!(
            names(&detail),
            [
                "Qwen3.8-27B-UD-IQ2_XXS",
                "Qwen3.8-27B-Q4_0",
                "Qwen3.8-27B-UD-Q4_K_XL",
                "BF16/Qwen3.8-27B-BF16"
            ]
        );
        let quants: Vec<_> = detail
            .variants
            .iter()
            .map(|view| view.variant.quant.as_deref())
            .collect();
        assert_eq!(
            quants,
            [Some("IQ2_XXS"), Some("Q4_0"), Some("Q4_K_XL"), Some("BF16")]
        );
        assert_eq!(detail.variants[3].variant.parts.len(), 2);
        assert!(detail.variants.iter().all(|view| view.estimate.kv_included));
        assert_eq!(detail.ctx, 8192);
        assert_eq!(fits(&detail), [None, None, None, None]);
        assert!(recommended_names(&detail).is_empty());
    }

    #[tokio::test]
    async fn model_detail_fit_and_recommended() {
        let detail = detail(INFO_GGUF, TREE, &rtx_4090()).await;
        let bytes: Vec<_> = detail
            .variants
            .iter()
            .map(|view| view.estimate.bytes)
            .collect();
        assert_eq!(
            bytes,
            [
                11_409_833_984,
                20_260_269_024,
                21_863_197_600,
                58_861_525_952
            ]
        );
        assert_eq!(
            fits(&detail),
            [
                Some(Fit::Gpu),
                Some(Fit::Gpu),
                Some(Fit::Ram),
                Some(Fit::NoFit)
            ]
        );
        assert_eq!(recommended_names(&detail), ["Qwen3.8-27B-Q4_0"]);
        assert_eq!(detail.budget, rtx_4090());
    }

    #[tokio::test]
    async fn model_detail_rtx4070_recommends_largest_ram() {
        let detail = detail(INFO_GGUF, TREE, &rtx_4070()).await;
        assert_eq!(
            fits(&detail),
            [
                Some(Fit::Ram),
                Some(Fit::Ram),
                Some(Fit::Ram),
                Some(Fit::NoFit)
            ]
        );
        assert_eq!(recommended_names(&detail), ["Qwen3.8-27B-UD-Q4_K_XL"]);
    }

    #[tokio::test]
    async fn model_detail_incomplete_variant_no_fit() {
        let mut entries: Vec<serde_json::Value> = serde_json::from_str(TREE).unwrap();
        entries.retain(|entry| {
            let path = entry["path"].as_str().unwrap_or_default();
            path == "BF16/Qwen3.8-27B-BF16-00001-of-00002.gguf" || path == "Qwen3.8-27B-Q4_0.gguf"
        });
        let tree = serde_json::to_string(&entries).unwrap();
        let detail = detail(INFO_GGUF, &tree, &rtx_4090()).await;
        let bf16 = detail
            .variants
            .iter()
            .find(|view| view.variant.quant.as_deref() == Some("BF16"))
            .unwrap();
        assert_eq!(
            variant_names(&detail),
            ["Qwen3.8-27B-Q4_0", "BF16/Qwen3.8-27B-BF16"]
        );
        assert!(!bf16.variant.complete);
        assert_eq!(bf16.fit, None);
        assert!(!bf16.recommended);
        assert_eq!(recommended_names(&detail), ["Qwen3.8-27B-Q4_0"]);
    }

    #[tokio::test]
    async fn model_detail_without_gguf_metadata() {
        let detail = detail(INFO_NO_GGUF, TREE_FLAT, &MemoryBudget::unknown()).await;
        assert!(!detail.variants.is_empty());
        assert!(
            detail
                .variants
                .iter()
                .all(|view| !view.estimate.kv_included)
        );
        assert_eq!(detail.ctx, 4096);
        assert!(detail.variants.iter().all(|view| view.fit.is_none()));
    }

    #[tokio::test]
    async fn model_detail_invalid_repo_no_request() {
        let server = MockServer::start().await;
        let result = service_for(&server)
            .model_detail("bad id", &MemoryBudget::unknown())
            .await;
        assert!(matches!(result, Err(HfError::InvalidRepoId)));
        assert!(server.received_requests().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn model_detail_not_found() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(404))
            .mount(&server)
            .await;
        let result = service_for(&server)
            .model_detail(REPO, &MemoryBudget::unknown())
            .await;
        assert!(matches!(result, Err(HfError::NotFound)));
    }

    fn search_params() -> SearchParams {
        SearchParams {
            query: "llama".to_owned(),
            sort: SortBy::Downloads,
            limit: 20,
        }
    }

    #[tokio::test]
    async fn search_hints_without_extra_requests() {
        let server = MockServer::start().await;
        mount_json(&server, "/api/models", SEARCH_PAGE).await;
        let results = service_for(&server)
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        assert_eq!(server.received_requests().await.unwrap().len(), 1);
        assert_eq!(results.items.len(), 2);
        let hint_8b = results.items[0].hint.unwrap();
        assert_eq!(
            hint_8b.estimate,
            MemoryEstimate {
                bytes: 6_481_006_131,
                kv_included: true
            }
        );
        assert_eq!(hint_8b.fit, Some(Fit::Gpu));
        let hint_1b = results.items[1].hint.unwrap();
        assert_eq!(hint_1b.estimate.bytes, 1_451_637_881);
        assert_eq!(hint_1b.fit, Some(Fit::Gpu));
    }

    #[tokio::test]
    async fn search_hint_estimates_70b_when_not_filtering() {
        let items = serde_json::from_str(SEARCH_PAGE).unwrap();
        let (results, requests) = search_page_with(items, &MemoryBudget::unknown()).await;
        assert_eq!(requests, 1);
        let hint_70b = results.items[2].hint.unwrap();
        assert_eq!(hint_70b.estimate.bytes, 52_761_967_679);
        assert_eq!(hint_70b.fit, None);
    }

    #[tokio::test]
    async fn search_item_without_gguf_has_no_hint() {
        let mut items: Vec<serde_json::Value> = serde_json::from_str(SEARCH_PAGE).unwrap();
        items.truncate(1);
        items[0].as_object_mut().unwrap().remove("gguf");
        let server = MockServer::start().await;
        mount_json(
            &server,
            "/api/models",
            &serde_json::to_string(&items).unwrap(),
        )
        .await;
        let results = service_for(&server)
            .search(&search_params(), &MemoryBudget::unknown())
            .await
            .unwrap();
        assert_eq!(results.items.len(), 1);
        assert_eq!(results.items[0].hint, None);
        assert_eq!(server.received_requests().await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn search_next_computes_hints() {
        let mut items: Vec<serde_json::Value> = serde_json::from_str(SEARCH_PAGE).unwrap();
        items.truncate(1);
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/api/models"))
            .and(query_param("cursor", "abc"))
            .respond_with(
                ResponseTemplate::new(200).set_body_string(serde_json::to_string(&items).unwrap()),
            )
            .mount(&server)
            .await;
        let next = Url::parse(&format!("{}/api/models?cursor=abc", server.uri())).unwrap();
        let results = service_for(&server)
            .search_next(&next, &rtx_4070())
            .await
            .unwrap();
        assert_eq!(results.items[0].hint.unwrap().fit, Some(Fit::Gpu));
        let requests = server.received_requests().await.unwrap();
        assert_eq!(requests.len(), 1);
        assert_eq!(requests[0].url.query(), Some("cursor=abc"));
    }

    fn page_item(template: usize, id: &str) -> serde_json::Value {
        let items: Vec<serde_json::Value> = serde_json::from_str(SEARCH_PAGE).unwrap();
        let mut item = items[template].clone();
        item["id"] = serde_json::json!(id);
        item
    }

    const FITS_8B: usize = 0;
    const FITS_1B: usize = 1;
    const NO_FIT_70B: usize = 2;

    async fn mount_page(
        server: &MockServer,
        cursor: Option<&str>,
        items: Vec<serde_json::Value>,
        next_cursor: Option<&str>,
    ) {
        let mut response =
            ResponseTemplate::new(200).set_body_string(serde_json::to_string(&items).unwrap());
        if let Some(next) = next_cursor {
            let link = format!("<{}/api/models?cursor={next}>; rel=\"next\"", server.uri());
            response = response.insert_header("link", link.as_str());
        }
        let mock = Mock::given(method("GET")).and(path("/api/models"));
        match cursor {
            Some(cursor) => mock.and(query_param("cursor", cursor)),
            None => mock.and(query_param_is_missing("cursor")),
        }
        .respond_with(response)
        .mount(server)
        .await;
    }

    fn policy(target_visible: usize, max_pages: usize) -> SearchPolicy {
        SearchPolicy {
            target_visible,
            max_pages,
        }
    }

    fn ids_of(results: &SearchResults) -> Vec<&str> {
        results
            .items
            .iter()
            .map(|item| item.model.id.as_str())
            .collect()
    }

    fn hidden(no_fit: u32, unknown_size: u32) -> HiddenCounts {
        HiddenCounts {
            no_fit,
            unknown_size,
        }
    }

    async fn search_page_with(
        items: Vec<serde_json::Value>,
        budget: &MemoryBudget,
    ) -> (SearchResults, usize) {
        let server = MockServer::start().await;
        mount_page(&server, None, items, None).await;
        let results = service_for(&server)
            .search(&search_params(), budget)
            .await
            .unwrap();
        (results, server.received_requests().await.unwrap().len())
    }

    #[tokio::test]
    async fn search_oculta_lo_que_no_cabe() {
        let items = serde_json::from_str(SEARCH_PAGE).unwrap();
        let (results, requests) = search_page_with(items, &rtx_4070()).await;
        assert_eq!(results.items.len(), 2);
        assert_eq!(results.hidden, hidden(1, 0));
        assert!(results.fit_filter);
        assert_eq!(requests, 1);
    }

    #[tokio::test]
    async fn search_sin_presupuesto_no_filtra() {
        let items = serde_json::from_str(SEARCH_PAGE).unwrap();
        let (results, _) = search_page_with(items, &MemoryBudget::unknown()).await;
        assert_eq!(results.items.len(), 3);
        assert_eq!(results.hidden, hidden(0, 0));
        assert!(!results.fit_filter);
    }

    #[tokio::test]
    async fn search_cuenta_sin_tamano() {
        let mut item = page_item(FITS_8B, "a/sin-tamano");
        item["gguf"].as_object_mut().unwrap().remove("total");
        let (results, _) = search_page_with(vec![item], &rtx_4070()).await;
        assert!(results.items.is_empty());
        assert_eq!(results.hidden, hidden(0, 1));
    }

    #[tokio::test]
    async fn search_incluye_multimodal() {
        let mut item = page_item(FITS_8B, "a/multimodal");
        item["pipeline_tag"] = serde_json::json!("image-text-to-text");
        let (results, _) = search_page_with(vec![item], &rtx_4070()).await;
        assert_eq!(ids_of(&results), ["a/multimodal"]);
    }

    #[tokio::test]
    async fn search_descarta_no_texto_sin_contar() {
        let mut speech = page_item(FITS_1B, "a/voz");
        speech["pipeline_tag"] = serde_json::json!("text-to-speech");
        let mut untagged = page_item(FITS_1B, "a/sin-tarea");
        untagged.as_object_mut().unwrap().remove("pipeline_tag");
        let (results, _) = search_page_with(vec![speech, untagged], &rtx_4070()).await;
        assert!(results.items.is_empty());
        assert_eq!(results.hidden, hidden(0, 0));
    }

    #[tokio::test]
    async fn search_sin_tarea_con_plantilla() {
        let mut item = page_item(FITS_1B, "a/chat");
        item.as_object_mut().unwrap().remove("pipeline_tag");
        item["gguf"]["chat_template"] = serde_json::json!("{{ messages }}");
        let (results, _) = search_page_with(vec![item], &rtx_4070()).await;
        assert_eq!(ids_of(&results), ["a/chat"]);
    }

    #[tokio::test]
    async fn search_no_texto_no_cuenta_para_objetivo() {
        let speech: Vec<_> = ["a/v1", "a/v2", "a/v3"]
            .iter()
            .map(|id| {
                let mut item = page_item(FITS_1B, id);
                item["pipeline_tag"] = serde_json::json!("text-to-speech");
                item
            })
            .collect();
        let server = MockServer::start().await;
        mount_page(&server, None, speech, Some("p2")).await;
        mount_page(
            &server,
            Some("p2"),
            vec![page_item(FITS_8B, "a/8b"), page_item(FITS_1B, "a/1b")],
            None,
        )
        .await;
        let results = service_for(&server)
            .with_search_policy(policy(2, 3))
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        assert_eq!(server.received_requests().await.unwrap().len(), 2);
        assert_eq!(ids_of(&results), ["a/8b", "a/1b"]);
    }

    #[tokio::test]
    async fn search_sigue_cursor_hasta_objetivo() {
        let server = MockServer::start().await;
        mount_page(
            &server,
            None,
            vec![page_item(NO_FIT_70B, "a/70b")],
            Some("p2"),
        )
        .await;
        mount_page(
            &server,
            Some("p2"),
            vec![
                page_item(FITS_8B, "a/8b"),
                page_item(FITS_1B, "a/1b"),
                page_item(FITS_8B, "a/8b-bis"),
            ],
            Some("p3"),
        )
        .await;
        let results = service_for(&server)
            .with_search_policy(policy(2, 3))
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        assert_eq!(server.received_requests().await.unwrap().len(), 2);
        assert_eq!(ids_of(&results), ["a/8b", "a/1b", "a/8b-bis"]);
        assert_eq!(results.hidden, hidden(1, 0));
        let expected = format!("{}/api/models?cursor=p3", server.uri());
        assert_eq!(results.next.map(String::from), Some(expected));
    }

    #[tokio::test]
    async fn search_para_en_max_pages() {
        let server = MockServer::start().await;
        for (cursor, next) in [(None, "p2"), (Some("p2"), "p3"), (Some("p3"), "p4")] {
            mount_page(
                &server,
                cursor,
                vec![page_item(NO_FIT_70B, &format!("a/70b-{next}"))],
                Some(next),
            )
            .await;
        }
        mount_page(
            &server,
            Some("p4"),
            vec![page_item(NO_FIT_70B, "a/70b-p4")],
            None,
        )
        .await;
        let results = service_for(&server)
            .with_search_policy(policy(2, 3))
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        let requests = server.received_requests().await.unwrap();
        assert_eq!(requests.len(), 3);
        assert!(
            requests
                .iter()
                .all(|request| request.url.query() != Some("cursor=p4"))
        );
        assert!(results.items.is_empty());
        assert_eq!(results.hidden, hidden(3, 0));
        let expected = format!("{}/api/models?cursor=p4", server.uri());
        assert_eq!(results.next.map(String::from), Some(expected));
    }

    #[tokio::test]
    async fn search_para_sin_cursor() {
        let server = MockServer::start().await;
        mount_page(&server, None, vec![page_item(NO_FIT_70B, "a/70b")], None).await;
        let results = service_for(&server)
            .with_search_policy(policy(20, 4))
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        assert_eq!(server.received_requests().await.unwrap().len(), 1);
        assert_eq!(results.next, None);
    }

    #[tokio::test]
    async fn search_deduplica_en_la_llamada() {
        let server = MockServer::start().await;
        mount_page(
            &server,
            None,
            vec![page_item(FITS_8B, "a/8b"), page_item(FITS_1B, "a/1b")],
            Some("p2"),
        )
        .await;
        mount_page(
            &server,
            Some("p2"),
            vec![page_item(FITS_8B, "a/8b"), page_item(NO_FIT_70B, "a/70b")],
            None,
        )
        .await;
        let results = service_for(&server)
            .with_search_policy(policy(3, 3))
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        assert_eq!(ids_of(&results), ["a/8b", "a/1b"]);
        assert_eq!(results.hidden, hidden(1, 0));
    }

    #[tokio::test]
    async fn search_next_tambien_filtra() {
        let server = MockServer::start().await;
        let items: Vec<serde_json::Value> = serde_json::from_str(SEARCH_PAGE).unwrap();
        mount_page(&server, Some("abc"), items, None).await;
        let next = Url::parse(&format!("{}/api/models?cursor=abc", server.uri())).unwrap();
        let results = service_for(&server)
            .search_next(&next, &rtx_4070())
            .await
            .unwrap();
        assert_eq!(results.items.len(), 2);
        assert_eq!(results.hidden, hidden(1, 0));
        assert!(results.fit_filter);
    }

    #[tokio::test]
    async fn search_cursor_ajeno_se_rechaza() {
        let server = MockServer::start().await;
        let response = ResponseTemplate::new(200)
            .set_body_string(serde_json::to_string(&[page_item(NO_FIT_70B, "a/70b")]).unwrap())
            .insert_header(
                "link",
                "<https://evil.example/api/models?cursor=x>; rel=\"next\"",
            );
        Mock::given(method("GET"))
            .and(path("/api/models"))
            .respond_with(response)
            .mount(&server)
            .await;
        let results = service_for(&server)
            .with_search_policy(policy(2, 3))
            .search(&search_params(), &rtx_4070())
            .await
            .unwrap();
        assert_eq!(server.received_requests().await.unwrap().len(), 1);
        assert_eq!(results.next, None);
    }

    #[tokio::test]
    async fn save_token_valid_stores() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let service = service_for(&server);
        let who = service.save_token(&raw_token()).await.unwrap();
        assert_eq!(who.name, "ejemplo");
        let stored = service.store.get().unwrap().unwrap();
        assert_eq!(stored.expose(), raw_token());
    }

    #[tokio::test]
    async fn save_token_unauthorized_not_stored() {
        let server = MockServer::start().await;
        mount_status(&server, "/api/whoami-v2", 401, "").await;
        let service = service_for(&server);
        let result = service.save_token(&raw_token()).await;
        assert!(matches!(result, Err(HfError::Unauthorized)));
        assert!(service.store.get().unwrap().is_none());
    }

    #[tokio::test]
    async fn save_token_bad_format_no_request() {
        let server = MockServer::start().await;
        let result = service_for(&server).save_token("abc").await;
        assert!(matches!(result, Err(HfError::InvalidToken)));
        assert!(server.received_requests().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn save_token_store_failure() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let service = service_with(&server, FailingStore);
        let result = service.save_token(&raw_token()).await;
        assert!(matches!(result, Err(HfError::Secret(_))));
    }

    #[tokio::test]
    async fn save_token_then_search_uses_bearer() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        mount_search_ok(&server).await;
        let service = service_for(&server);
        service.save_token(&raw_token()).await.unwrap();
        assert_eq!(search_authorization(&service, &server).await, bearer());
    }

    #[tokio::test]
    async fn delete_token_removes_and_drops_header() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        mount_search_ok(&server).await;
        let service = service_for(&server);
        service.save_token(&raw_token()).await.unwrap();
        service.delete_token().await.unwrap();
        assert!(service.store.get().unwrap().is_none());
        assert_eq!(search_authorization(&service, &server).await, None);
    }

    #[tokio::test]
    async fn delete_token_absent_ok() {
        let server = MockServer::start().await;
        assert!(service_for(&server).delete_token().await.is_ok());
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn delete_espera_al_guardado_en_curso() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let (entered_tx, entered_rx) = tokio::sync::oneshot::channel();
        let (release_tx, release_rx) = std::sync::mpsc::channel();
        let done = Arc::new(Mutex::new(Vec::new()));
        let store = GatedStore::new(entered_tx, release_rx, Arc::clone(&done));
        let service = Arc::new(service_with(&server, store));

        let saving = tokio::spawn({
            let service = Arc::clone(&service);
            async move { service.save_token(&raw_token()).await }
        });
        entered_rx.await.unwrap();
        let deleting = tokio::spawn({
            let service = Arc::clone(&service);
            async move { service.delete_token().await }
        });
        // Pasar por el pool bloqueante da tiempo a que un delete sin cerrojo
        // llegara al almacén, sin recurrir al reloj.
        for _ in 0..10 {
            tokio::task::yield_now().await;
            tokio::task::spawn_blocking(|| ()).await.unwrap();
        }
        assert!(!deleting.is_finished());
        assert!(done.lock().unwrap().is_empty());

        release_tx.send(()).unwrap();
        saving.await.unwrap().unwrap();
        deleting.await.unwrap().unwrap();
        assert_eq!(*done.lock().unwrap(), ["set", "delete"]);
        assert!(service.store.get().unwrap().is_none());
        assert!(service.current_token().is_none());
    }

    #[tokio::test]
    async fn guardar_y_borrar_en_secuencia_coinciden() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let service = service_for(&server);
        service.save_token(&raw_token()).await.unwrap();
        service.delete_token().await.unwrap();
        assert!(service.store.get().unwrap().is_none());
        assert!(service.current_token().is_none());

        service.save_token(&raw_token()).await.unwrap();
        let stored = service.store.get().unwrap().unwrap();
        assert_eq!(stored.expose(), raw_token());
        assert_eq!(service.current_token().unwrap().expose(), raw_token());
    }

    type CallLog = Arc<Mutex<Vec<(&'static str, ThreadId)>>>;

    fn recording_service(server: &MockServer, inner: MemoryStore) -> (HfService, CallLog) {
        let calls = CallLog::default();
        let store = ThreadRecordingStore::new(inner, Arc::clone(&calls));
        let service = service_with(server, store);
        calls.lock().unwrap().clear();
        (service, calls)
    }

    fn assert_called_off_test_thread(calls: &CallLog, operation: &'static str) {
        let calls = calls.lock().unwrap();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, operation);
        assert_ne!(calls[0].1, std::thread::current().id());
    }

    #[tokio::test]
    async fn token_status_lee_el_almacen_fuera_del_hilo_async() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let (service, calls) = recording_service(&server, MemoryStore::with_token(token()));
        service.token_status().await.unwrap();
        assert_called_off_test_thread(&calls, "get");
    }

    #[tokio::test]
    async fn save_token_escribe_el_almacen_fuera_del_hilo_async() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let (service, calls) = recording_service(&server, MemoryStore::default());
        service.save_token(&raw_token()).await.unwrap();
        assert_called_off_test_thread(&calls, "set");
    }

    #[tokio::test]
    async fn delete_token_borra_el_almacen_fuera_del_hilo_async() {
        let server = MockServer::start().await;
        let (service, calls) = recording_service(&server, MemoryStore::with_token(token()));
        service.delete_token().await.unwrap();
        assert_called_off_test_thread(&calls, "delete");
    }

    #[tokio::test]
    async fn token_status_panico_del_almacen_es_secret() {
        let server = MockServer::start().await;
        let armed = Arc::new(AtomicBool::new(false));
        let service = service_with(&server, PanickingStore::new(Arc::clone(&armed)));
        armed.store(true, Ordering::SeqCst);
        let result = service.token_status().await;
        assert!(matches!(result, Err(HfError::Secret(_))));
        assert!(server.received_requests().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn status_store_failure_propagates() {
        let server = MockServer::start().await;
        let service = service_with(&server, FailingStore);
        let result = service.token_status().await;
        assert!(matches!(result, Err(HfError::Secret(_))));
        assert!(server.received_requests().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn status_no_token() {
        let server = MockServer::start().await;
        let status = service_for(&server).token_status().await.unwrap();
        assert_eq!(
            status,
            TokenStatus {
                present: false,
                user: None,
                invalid: false
            }
        );
        assert!(server.received_requests().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn status_valid_token() {
        let server = MockServer::start().await;
        mount_whoami(&server).await;
        let service = service_with(&server, MemoryStore::with_token(token()));
        assert_eq!(
            service.token_status().await.unwrap(),
            TokenStatus {
                present: true,
                user: Some("ejemplo".to_owned()),
                invalid: false
            }
        );
    }

    #[tokio::test]
    async fn status_revoked_token() {
        let server = MockServer::start().await;
        mount_status(&server, "/api/whoami-v2", 401, "").await;
        let service = service_with(&server, MemoryStore::with_token(token()));
        assert_eq!(service.token_status().await.unwrap(), present_no_user(true));
        assert!(service.store.get().unwrap().is_some());
    }

    #[tokio::test]
    async fn status_network_error() {
        let store = MemoryStore::with_token(token());
        let service = HfService::new(reqwest::Client::new(), closed_port_base(), Box::new(store));
        assert_eq!(
            service.token_status().await.unwrap(),
            present_no_user(false)
        );
    }

    #[tokio::test]
    async fn service_loads_stored_token_on_new() {
        let server = MockServer::start().await;
        mount_search_ok(&server).await;
        let service = service_with(&server, MemoryStore::with_token(token()));
        assert_eq!(search_authorization(&service, &server).await, bearer());
    }

    #[tokio::test]
    async fn service_new_store_failure_starts_without_token() {
        let server = MockServer::start().await;
        mount_search_ok(&server).await;
        let service = service_with(&server, FailingStore);
        assert_eq!(search_authorization(&service, &server).await, None);
    }

    #[test]
    fn hf_service_token_en_memoria() {
        let service = HfService::new(
            reqwest::Client::new(),
            Url::parse("http://127.0.0.1:1/").unwrap(),
            Box::new(MemoryStore::with_token(token())),
        );
        service.store.delete().unwrap();
        assert_eq!(service.current_token().unwrap().expose(), raw_token());
    }

    #[tokio::test]
    async fn hf_service_token_tras_borrar() {
        let service = HfService::new(
            reqwest::Client::new(),
            Url::parse("http://127.0.0.1:1/").unwrap(),
            Box::new(MemoryStore::with_token(token())),
        );
        service.delete_token().await.unwrap();
        assert!(service.current_token().is_none());
    }
}
