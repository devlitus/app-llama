//! Consulta a Hugging Face de los valores del proveedor, fuera de `profile_get`.

use app_llama_core::config::ProviderSampling;
use app_llama_core::config::provider::{CacheDecision, ProviderStatus, cache_entry_for};
use app_llama_core::config::provider_store::CachedDefaults;
use app_llama_core::hf::{HfError, HfService, SettingsSheet};
use app_llama_core::library::{LibraryEntry, LibraryError};
use tauri::State;

use super::super::error::ErrorPayload;
use super::super::hf::HfAppState;
use super::super::library::{lock, run_blocking};
use super::{ProfileSources, ProfileView, ProfilesAppState, SourcesHost, view_of};

/// De dónde salen los ajustes que publica el proveedor de un repo.
trait ProviderSettingsSource {
    async fn settings(&self, repo: &str) -> Result<SettingsSheet, HfError>;
}

impl ProviderSettingsSource for HfService {
    async fn settings(&self, repo: &str) -> Result<SettingsSheet, HfError> {
        Ok(self.model_sheet(repo).await?.settings)
    }
}

fn entry_and_view(
    id: &str,
    sources: &ProfileSources<'_>,
) -> Result<(LibraryEntry, ProfileView), LibraryError> {
    let entry = (sources.find)(id)?;
    let view = view_of(&entry, sources);
    Ok((entry, view))
}

/// Qué hacer con la respuesta de la fuente.
fn decision_for(response: Result<SettingsSheet, HfError>) -> Result<CacheDecision, HfError> {
    match response {
        Ok(settings) => Ok(cache_entry_for(&settings)),
        // Un repo que no existe no publica ajustes (D3): sin cachearlo se consultaría siempre.
        Err(HfError::NotFound) => Ok(CacheDecision::Store(ProviderSampling::default())),
        Err(error) => Err(error),
    }
}

fn apply_decision(
    entry: &LibraryEntry,
    repo: String,
    decision: CacheDecision,
    sources: &ProfileSources<'_>,
) -> Result<ProfileView, LibraryError> {
    match decision {
        CacheDecision::Store(values) => {
            lock(sources.provider).put(&entry.id, CachedDefaults { repo, values })?;
            Ok(view_of(entry, sources))
        }
        CacheDecision::Restricted => {
            let mut view = view_of(entry, sources);
            view.provider.status = ProviderStatus::Restricted;
            Ok(view)
        }
    }
}

/// Consulta la fuente aunque ya haya caché: la UI solo la llama con estado `pending`.
async fn refresh_provider<H: SourcesHost>(
    id: String,
    host: H,
    source: &impl ProviderSettingsSource,
) -> Result<ProfileView, ErrorPayload> {
    let reader = host.clone();
    let (entry, view) =
        run_blocking(move || reader.with_sources(|sources| entry_and_view(&id, sources))).await?;
    // Solo hay repo cuando Hugging Face es la fuente: ni con GGUF ni sin origen conocido.
    let Some(repo) = view.provider.repo.clone() else {
        return Ok(view);
    };
    let decision = decision_for(source.settings(&repo).await)?;
    run_blocking(move || {
        host.with_sources(|sources| apply_decision(&entry, repo, decision, sources))
    })
    .await
}

#[tauri::command]
pub async fn profile_provider_refresh(
    profiles: State<'_, ProfilesAppState>,
    hf: State<'_, HfAppState>,
    model_id: String,
) -> Result<ProfileView, ErrorPayload> {
    let service = hf.service();
    refresh_provider(model_id, profiles.inner().clone(), service.as_ref()).await
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use app_llama_core::config::provider_store::ProviderDefaultsStore;
    use app_llama_core::gguf::GgufSummary;
    use app_llama_core::hf::{GenerationDefaults, SheetSource, SourceStatus};
    use app_llama_core::library::Origin;

    use super::super::tests::{
        Stores, downloaded_entry, saved_with_temperature, summary, temperature,
    };
    use super::*;

    /// Fuente en memoria: responde una vez y anota los repos consultados.
    struct FakeSource {
        response: Mutex<Option<Result<SettingsSheet, HfError>>>,
        repos: Mutex<Vec<String>>,
    }

    impl FakeSource {
        fn new(response: Result<SettingsSheet, HfError>) -> Self {
            Self {
                response: Mutex::new(Some(response)),
                repos: Mutex::new(Vec::new()),
            }
        }

        fn calls(&self) -> Vec<String> {
            lock(&self.repos).clone()
        }
    }

    impl ProviderSettingsSource for FakeSource {
        async fn settings(&self, repo: &str) -> Result<SettingsSheet, HfError> {
            lock(&self.repos).push(repo.to_owned());
            lock(&self.response).take().expect("una sola consulta")
        }
    }

    fn sheet(status: SourceStatus, values: Option<GenerationDefaults>) -> SettingsSheet {
        SettingsSheet {
            status,
            source: SheetSource::Base,
            values,
        }
    }

    fn recommending(temperature: f64) -> FakeSource {
        FakeSource::new(Ok(sheet(
            SourceStatus::Ok,
            Some(GenerationDefaults {
                temperature: Some(temperature),
                top_k: Some(20),
                ..GenerationDefaults::default()
            }),
        )))
    }

    /// Una biblioteca de una sola entrada sobre los almacenes temporales.
    #[derive(Clone)]
    struct Host {
        stores: Arc<Stores>,
        entry: LibraryEntry,
    }

    impl Host {
        fn new(origin: Origin) -> Self {
            let stores = Stores::new();
            let entry = downloaded_entry(&stores, origin);
            Self {
                stores: Arc::new(stores),
                entry,
            }
        }

        fn refresh(&self, source: &FakeSource) -> Result<ProfileView, ErrorPayload> {
            self.refresh_id(&self.entry.id, source)
        }

        fn refresh_id(&self, id: &str, source: &FakeSource) -> Result<ProfileView, ErrorPayload> {
            tauri::async_runtime::block_on(refresh_provider(id.to_owned(), self.clone(), source))
        }

        fn cached(&self) -> Option<CachedDefaults> {
            ProviderDefaultsStore::load(self.stores.base.path())
                .expect("recarga")
                .get(&self.entry.id)
        }
    }

    impl SourcesHost for Host {
        fn with_sources<T>(&self, task: impl FnOnce(&ProfileSources<'_>) -> T) -> T {
            let find = |id: &str| {
                if id == self.entry.id {
                    Ok(self.entry.clone())
                } else {
                    Err(LibraryError::UnknownModel)
                }
            };
            self.stores.run(&find, task)
        }
    }

    #[test]
    fn refresh_guarda_y_devuelve_hf() {
        let host = Host::new(Origin::Local);
        let source = recommending(0.7);
        let view = host.refresh(&source).expect("consulta");
        assert_eq!(view.provider.status, ProviderStatus::HuggingFace);
        assert_eq!(view.profile.temperature, 0.7);
        assert_eq!(view.profile.top_k, 20);
        let expected = CachedDefaults {
            repo: "o/r".to_owned(),
            values: ProviderSampling {
                top_k: Some(20),
                ..temperature(0.7)
            },
        };
        assert_eq!(host.cached(), Some(expected));
        assert_eq!(source.calls(), ["o/r"]);
    }

    #[test]
    fn refresh_missing_cachea_vacio() {
        let host = Host::new(Origin::Local);
        let source = FakeSource::new(Ok(sheet(SourceStatus::Missing, None)));
        let view = host.refresh(&source).expect("consulta");
        assert_eq!(view.provider.status, ProviderStatus::None);
        assert_eq!(
            host.cached().map(|entry| entry.values),
            Some(ProviderSampling::default())
        );
    }

    #[test]
    fn refresh_restricted_no_cachea() {
        let host = Host::new(Origin::Local);
        let source = FakeSource::new(Ok(sheet(SourceStatus::Restricted, None)));
        let view = host.refresh(&source).expect("consulta");
        assert_eq!(view.provider.status, ProviderStatus::Restricted);
        assert_eq!(view.provider.repo.as_deref(), Some("o/r"));
        assert_eq!(host.cached(), None);
    }

    #[test]
    fn refresh_repo_inexistente_cachea_vacio() {
        let host = Host::new(Origin::Local);
        let source = FakeSource::new(Err(HfError::NotFound));
        let view = host.refresh(&source).expect("sin ajustes");
        assert_eq!(view.provider.status, ProviderStatus::None);
        assert_eq!(
            host.cached().map(|entry| entry.values),
            Some(ProviderSampling::default())
        );
        assert_eq!(source.calls(), ["o/r"]);
    }

    #[test]
    fn refresh_restricted_conserva_entrada_previa() {
        let host = Host::new(Origin::Local);
        host.stores.cache(&host.entry.id, "o/r", temperature(0.6));
        let before = host.cached();
        let source = FakeSource::new(Ok(sheet(SourceStatus::Restricted, None)));
        let view = host.refresh(&source).expect("consulta");
        assert_eq!(view.provider.status, ProviderStatus::Restricted);
        assert_eq!(view.provider.values, temperature(0.6));
        assert_eq!(view.profile.temperature, 0.6);
        assert_eq!(host.cached(), before);
    }

    #[test]
    fn refresh_error_de_red_no_toca_cache() {
        let host = Host::new(Origin::Local);
        host.stores.cache(&host.entry.id, "x/y", temperature(0.6));
        let before = host.cached();
        let source = FakeSource::new(Err(HfError::Network));
        let error = host.refresh(&source).expect_err("sin red");
        assert_eq!(error.code, "Network");
        assert_eq!(host.cached(), before);
    }

    #[test]
    fn refresh_con_gguf_no_llama_a_la_fuente() {
        let mut host = Host::new(Origin::Local);
        host.entry.summary = Some(GgufSummary {
            sampling: temperature(0.6),
            ..summary(None, None, false)
        });
        let source = recommending(0.7);
        let view = host.refresh(&source).expect("vista");
        assert_eq!(view.provider.status, ProviderStatus::Gguf);
        assert!(source.calls().is_empty());
    }

    #[test]
    fn refresh_sin_repo_no_llama_a_la_fuente() {
        let host = Host::new(Origin::Referenced);
        let source = recommending(0.7);
        let view = host.refresh(&source).expect("vista");
        assert_eq!(view.provider.status, ProviderStatus::Unavailable);
        assert!(source.calls().is_empty());
    }

    #[test]
    fn refresh_reescribe_entrada_previa() {
        let host = Host::new(Origin::Local);
        host.stores.cache(&host.entry.id, "o/r", temperature(0.6));
        host.refresh(&recommending(0.7)).expect("consulta");
        assert_eq!(
            host.cached().and_then(|entry| entry.values.temperature),
            Some(0.7)
        );
    }

    #[test]
    fn refresh_guardado_no_cambia_el_perfil() {
        let host = Host::new(Origin::Local);
        lock(&host.stores.profiles)
            .save(&host.entry.id, saved_with_temperature(0.3))
            .expect("guarda");
        let view = host.refresh(&recommending(0.7)).expect("consulta");
        assert!(view.saved);
        assert_eq!(view.profile.temperature, 0.3);
        assert_eq!(view.provider.values.temperature, Some(0.7));
    }

    #[test]
    fn refresh_modelo_desconocido() {
        let host = Host::new(Origin::Local);
        let source = recommending(0.7);
        let error = host.refresh_id("nada", &source).expect_err("desconocido");
        assert_eq!(error.code, "UnknownModel");
        assert!(source.calls().is_empty());
    }
}
