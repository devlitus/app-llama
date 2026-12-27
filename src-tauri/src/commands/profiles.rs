//! Comandos Tauri de los perfiles de ejecución por modelo.
use std::path::Path;
use std::sync::{Arc, Mutex};

use app_llama_core::config::provider::{ProviderResolution, ProviderStatus, resolve_provider};
use app_llama_core::config::provider_store::ProviderDefaultsStore;
use app_llama_core::config::{
    FieldError, MIN_CTX_SIZE, ModelHints, ModelProfile, ProfileStore, ProviderSampling, validate,
};
use app_llama_core::gguf::GgufSummary;
use app_llama_core::library::{LibraryEntry, LibraryError, origin_repo};
use serde::Serialize;
use tauri::State;

use super::error::ErrorPayload;
use super::library::{LibraryAppState, lock, run_blocking};

pub mod provider;

/// Busca un modelo de la biblioteca por su `id`.
type FindEntry<'a> = &'a dyn Fn(&str) -> Result<LibraryEntry, LibraryError>;

/// Un contexto menor que el mínimo del perfil no deja ningún `ctx_size` válido (#112),
/// así que se trata como ausente.
fn hints_from_summary(summary: Option<&GgufSummary>) -> ModelHints {
    let saturate = |value: u64| u32::try_from(value).unwrap_or(u32::MAX);
    ModelHints {
        context_length: summary
            .and_then(|summary| summary.context_length)
            .map(saturate)
            .filter(|&length| length >= MIN_CTX_SIZE),
        block_count: summary
            .and_then(|summary| summary.block_count)
            .map(saturate),
        has_chat_template: summary.is_some_and(|summary| summary.chat_template.is_some()),
        ..ModelHints::default()
    }
}

/// Lo que hace falta para resolver el perfil de un modelo sin tocar la red.
struct ProfileSources<'a> {
    profiles: &'a Mutex<ProfileStore>,
    provider: &'a Mutex<ProviderDefaultsStore>,
    models_dir: &'a Path,
    find: FindEntry<'a>,
}

/// De dónde salen los valores de muestreo que la UI muestra como «del proveedor».
#[derive(Debug, Serialize)]
pub struct ProviderView {
    status: ProviderStatus,
    repo: Option<String>,
    values: ProviderSampling,
}

impl From<ProviderResolution> for ProviderView {
    fn from(resolution: ProviderResolution) -> Self {
        Self {
            status: resolution.status,
            repo: resolution.repo,
            values: resolution.values,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ProfileView {
    profile: ModelProfile,
    saved: bool,
    provider: ProviderView,
}

fn hints_for(
    entry: &LibraryEntry,
    models_dir: &Path,
    provider: &Mutex<ProviderDefaultsStore>,
) -> (ModelHints, ProviderResolution) {
    let gguf = entry
        .summary
        .as_ref()
        .map(|summary| summary.sampling)
        .unwrap_or_default();
    let repo = origin_repo(entry, models_dir);
    let cached = lock(provider).get(&entry.id);
    let resolution = resolve_provider(&gguf, repo.as_ref(), cached.as_ref());
    let hints = ModelHints {
        sampling: resolution.values,
        ..hints_from_summary(entry.summary.as_ref())
    };
    (hints, resolution)
}

/// El perfil guardado o, si no hay, el defecto de los hints: el mismo que se lanza.
fn view_of(entry: &LibraryEntry, sources: &ProfileSources<'_>) -> ProfileView {
    let (hints, resolution) = hints_for(entry, sources.models_dir, sources.provider);
    let profiles = lock(sources.profiles);
    ProfileView {
        saved: profiles.get(&entry.id).is_some(),
        profile: profiles.profile_for(&entry.id, &hints),
        provider: resolution.into(),
    }
}

fn entry_and_profile(
    id: &str,
    sources: &ProfileSources<'_>,
) -> Result<(LibraryEntry, ModelProfile), LibraryError> {
    let entry = (sources.find)(id)?;
    let profile = view_of(&entry, sources).profile;
    Ok((entry, profile))
}

fn get_profile(id: &str, sources: &ProfileSources<'_>) -> Result<ProfileView, LibraryError> {
    Ok(view_of(&(sources.find)(id)?, sources))
}

/// Con errores de validación no guarda nada y los devuelve; vacío significa guardado.
fn save_profile(
    id: &str,
    profile: ModelProfile,
    sources: &ProfileSources<'_>,
) -> Result<Vec<FieldError>, LibraryError> {
    let entry = (sources.find)(id)?;
    let (hints, _) = hints_for(&entry, sources.models_dir, sources.provider);
    if let Err(errors) = validate(&profile, &hints) {
        return Ok(errors);
    }
    lock(sources.profiles).save(id, profile)?;
    Ok(Vec::new())
}

fn reset_profile(id: &str, sources: &ProfileSources<'_>) -> Result<ProfileView, LibraryError> {
    let entry = (sources.find)(id)?;
    lock(sources.profiles).remove(id)?;
    Ok(view_of(&entry, sources))
}

/// Cada almacén va detrás de un `Mutex`: su fichero temporal tiene nombre fijo.
#[derive(Clone)]
pub struct ProfilesAppState {
    store: Arc<Mutex<ProfileStore>>,
    provider: Arc<Mutex<ProviderDefaultsStore>>,
    library: LibraryAppState,
}

/// Da acceso a las fuentes del perfil a las tareas que corren en otro hilo.
trait SourcesHost: Clone + Send + 'static {
    fn with_sources<T>(&self, task: impl FnOnce(&ProfileSources<'_>) -> T) -> T;
}

impl SourcesHost for ProfilesAppState {
    /// El directorio de modelos se pide en cada llamada: se puede cambiar en Ajustes.
    fn with_sources<T>(&self, task: impl FnOnce(&ProfileSources<'_>) -> T) -> T {
        task(&ProfileSources {
            profiles: &self.store,
            provider: &self.provider,
            models_dir: &self.library.models_dir(),
            find: &|id| self.library.find_entry(id),
        })
    }
}

impl ProfilesAppState {
    /// El modelo y el perfil con el que se lanza (el guardado o el defecto de sus hints).
    pub(super) fn entry_and_profile(
        &self,
        model_id: &str,
    ) -> Result<(LibraryEntry, ModelProfile), LibraryError> {
        self.with_sources(|sources| entry_and_profile(model_id, sources))
    }
}

pub fn production_state(
    local_data_dir: &Path,
    library: LibraryAppState,
) -> std::io::Result<ProfilesAppState> {
    Ok(ProfilesAppState {
        store: Arc::new(Mutex::new(ProfileStore::load(local_data_dir)?)),
        provider: Arc::new(Mutex::new(ProviderDefaultsStore::load(local_data_dir)?)),
        library,
    })
}

#[tauri::command]
pub async fn profile_get(
    state: State<'_, ProfilesAppState>,
    model_id: String,
) -> Result<ProfileView, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || state.with_sources(|sources| get_profile(&model_id, sources))).await
}

#[tauri::command]
pub async fn profile_save(
    state: State<'_, ProfilesAppState>,
    model_id: String,
    profile: ModelProfile,
) -> Result<Vec<FieldError>, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || state.with_sources(|sources| save_profile(&model_id, profile, sources)))
        .await
}

#[tauri::command]
pub async fn profile_reset(
    state: State<'_, ProfilesAppState>,
    model_id: String,
) -> Result<ProfileView, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || state.with_sources(|sources| reset_profile(&model_id, sources))).await
}

#[cfg(test)]
mod tests {
    use super::super::library::{find_entry_in, write_minimal_gguf};
    use super::*;
    use app_llama_core::config::provider_store::CachedDefaults;
    use app_llama_core::config::{FlashAttn, GpuLayers, ModelProfile, default_profile};
    use app_llama_core::library::{IndexStore, ModelStatus, Origin};
    use serde_json::json;
    use std::fs;
    use std::path::PathBuf;

    pub(super) fn summary(
        context_length: Option<u64>,
        block_count: Option<u64>,
        template: bool,
    ) -> GgufSummary {
        GgufSummary {
            version: 3,
            architecture: None,
            name: None,
            context_length,
            block_count,
            parameter_count: 0,
            size_label: None,
            quantization: None,
            chat_template: template.then(|| "{{x}}".to_owned()),
            split: None,
            tensor_count: 0,
            sampling: ProviderSampling::default(),
        }
    }

    #[test]
    fn hints_desde_resumen_completo() {
        let hints = hints_from_summary(Some(&summary(Some(32768), Some(32), true)));
        assert_eq!(
            hints,
            ModelHints {
                context_length: Some(32768),
                block_count: Some(32),
                has_chat_template: true,
                ..ModelHints::default()
            }
        );
    }

    #[test]
    fn hints_contexto_fuera_de_u32() {
        let hints = hints_from_summary(Some(&summary(Some(u64::MAX), Some(u64::MAX), false)));
        assert_eq!(hints.context_length, Some(u32::MAX));
        assert_eq!(hints.block_count, Some(u32::MAX));
    }

    #[test]
    fn hints_sin_resumen() {
        assert_eq!(
            hints_from_summary(None),
            ModelHints {
                context_length: None,
                block_count: None,
                has_chat_template: false,
                ..ModelHints::default()
            }
        );
    }

    // Un contexto menor que el mínimo del perfil no deja ningún `ctx_size` válido (#112).
    #[test]
    fn hints_contexto_menor_que_el_minimo_se_trata_como_ausente() {
        for length in [0, 127] {
            let hints = hints_from_summary(Some(&summary(Some(length), Some(32), false)));
            assert_eq!(hints.context_length, None);
        }
    }

    #[test]
    fn hints_contexto_en_el_minimo_se_conserva() {
        let hints = hints_from_summary(Some(&summary(Some(128), None, false)));
        assert_eq!(hints.context_length, Some(128));
    }

    /// Los dos almacenes sobre un directorio temporal; `models/` es el directorio de modelos.
    pub(super) struct Stores {
        pub(super) base: tempfile::TempDir,
        pub(super) profiles: Mutex<ProfileStore>,
        provider: Mutex<ProviderDefaultsStore>,
    }

    impl Stores {
        pub(super) fn new() -> Self {
            let base = tempfile::tempdir().expect("tempdir");
            let profiles = Mutex::new(ProfileStore::load(base.path()).expect("almacén"));
            let provider = Mutex::new(ProviderDefaultsStore::load(base.path()).expect("caché"));
            Self {
                base,
                profiles,
                provider,
            }
        }

        fn models_dir(&self) -> PathBuf {
            self.base.path().join("models")
        }

        pub(super) fn run<T>(
            &self,
            find: FindEntry<'_>,
            task: impl FnOnce(&ProfileSources<'_>) -> T,
        ) -> T {
            task(&ProfileSources {
                profiles: &self.profiles,
                provider: &self.provider,
                models_dir: &self.models_dir(),
                find,
            })
        }

        fn profiles_file(&self) -> PathBuf {
            self.base.path().join("profiles.json")
        }

        fn saved_profile(&self, id: &str) -> Option<ModelProfile> {
            ProfileStore::load(self.base.path())
                .expect("recarga")
                .get(id)
        }

        pub(super) fn cache(&self, id: &str, repo: &str, values: ProviderSampling) {
            let entry = CachedDefaults {
                repo: repo.to_owned(),
                values,
            };
            lock(&self.provider).put(id, entry).expect("cachea");
        }
    }

    /// Un directorio de modelos con un GGUF válido mínimo y el buscador de entradas
    /// de producción (`find_entry_in`), como hace `LibraryAppState::find_entry`.
    struct Fixture {
        stores: Stores,
        index: Mutex<IndexStore>,
        model_id: String,
    }

    impl Fixture {
        fn new() -> Self {
            let stores = Stores::new();
            let model = stores.models_dir().join("a.gguf");
            write_minimal_gguf(&model);
            let index = Mutex::new(IndexStore::load(stores.base.path()).expect("índice"));
            Self {
                model_id: model.to_string_lossy().into_owned(),
                stores,
                index,
            }
        }

        fn run<T>(&self, task: impl FnOnce(&ProfileSources<'_>) -> T) -> T {
            let find = |id: &str| find_entry_in(id, &self.stores.models_dir(), &self.index);
            self.stores.run(&find, task)
        }
    }

    fn default_for_fixture() -> ModelProfile {
        default_profile(&ModelHints::default())
    }

    fn get(fixture: &Fixture, id: &str) -> Result<ModelProfile, LibraryError> {
        fixture.run(|sources| Ok(get_profile(id, sources)?.profile))
    }

    fn save(
        fixture: &Fixture,
        id: &str,
        profile: ModelProfile,
    ) -> Result<Vec<FieldError>, LibraryError> {
        fixture.run(|sources| save_profile(id, profile, sources))
    }

    fn reset(fixture: &Fixture, id: &str) -> Result<ModelProfile, LibraryError> {
        fixture.run(|sources| Ok(reset_profile(id, sources)?.profile))
    }

    #[test]
    fn perfil_de_modelo_sin_guardar_es_el_defecto() {
        let fixture = Fixture::new();
        assert_eq!(
            get(&fixture, &fixture.model_id).expect("perfil"),
            default_for_fixture()
        );
    }

    #[test]
    fn entrada_y_perfil_devuelven_el_modelo_y_el_perfil_guardado() {
        let fixture = Fixture::new();
        let profile = ModelProfile {
            port: 9000,
            ..ModelProfile::default()
        };
        save(&fixture, &fixture.model_id, profile.clone()).expect("guarda");
        let (entry, found) = fixture
            .run(|sources| entry_and_profile(&fixture.model_id, sources))
            .expect("modelo conocido");
        assert_eq!(entry.id, fixture.model_id);
        assert_eq!(found, profile);
    }

    #[test]
    fn entrada_y_perfil_de_id_desconocido() {
        let fixture = Fixture::new();
        let result = fixture.run(|sources| entry_and_profile("nada", sources));
        assert!(matches!(result, Err(LibraryError::UnknownModel)));
    }

    #[test]
    fn guardar_perfil_invalido_no_escribe() {
        let fixture = Fixture::new();
        let profile = ModelProfile {
            top_p: 1.5,
            ..ModelProfile::default()
        };
        let errors = save(&fixture, &fixture.model_id, profile).expect("responde");
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].field, "top_p");
        assert!(!fixture.stores.profiles_file().exists());
    }

    #[test]
    fn guardar_perfil_valido_persiste() {
        let fixture = Fixture::new();
        let profile = ModelProfile {
            port: 9000,
            ..ModelProfile::default()
        };
        assert_eq!(
            save(&fixture, &fixture.model_id, profile.clone()).expect("guarda"),
            vec![]
        );
        assert_eq!(
            fixture.stores.saved_profile(&fixture.model_id),
            Some(profile.clone())
        );
        assert_eq!(get(&fixture, &fixture.model_id).expect("perfil"), profile);
    }

    #[test]
    fn restablecer_borra_el_guardado_y_devuelve_el_defecto() {
        let fixture = Fixture::new();
        let profile = ModelProfile {
            port: 9000,
            ..ModelProfile::default()
        };
        save(&fixture, &fixture.model_id, profile).expect("guarda");
        assert_eq!(
            reset(&fixture, &fixture.model_id).expect("restablece"),
            default_for_fixture()
        );
        assert_eq!(fixture.stores.saved_profile(&fixture.model_id), None);
    }

    const HINTED_ID: &str = "hinted";

    /// Entrada con metadatos de contexto, capas y plantilla, sin tocar disco.
    fn hinted_find(id: &str) -> Result<LibraryEntry, LibraryError> {
        if id != HINTED_ID {
            return Err(LibraryError::UnknownModel);
        }
        Ok(LibraryEntry {
            id: HINTED_ID.to_owned(),
            display_name: "hinted".to_owned(),
            origin: Origin::Local,
            files: Vec::new(),
            total_bytes: 0,
            shards: 1,
            summary: Some(summary(Some(32768), Some(32), true)),
            status: ModelStatus::Ready,
        })
    }

    fn hinted_defaults() -> ModelProfile {
        default_profile(&ModelHints {
            context_length: Some(32768),
            block_count: Some(32),
            has_chat_template: true,
            ..ModelHints::default()
        })
    }

    #[test]
    fn get_aplica_los_hints_del_modelo() {
        let stores = Stores::new();
        let view = stores
            .run(&hinted_find, |sources| get_profile(HINTED_ID, sources))
            .expect("perfil");
        assert_eq!(view.profile, hinted_defaults());
        assert_eq!(view.profile.ctx_size, 8192);
        assert_eq!(view.profile.chat_template, None);
    }

    #[test]
    fn save_valida_contra_los_hints_del_modelo() {
        let stores = Stores::new();
        let profile = ModelProfile {
            n_gpu_layers: GpuLayers::Exact(40),
            ..hinted_defaults()
        };
        let errors = stores
            .run(&hinted_find, |sources| {
                save_profile(HINTED_ID, profile, sources)
            })
            .expect("responde");
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].field, "n_gpu_layers");
        assert!(!stores.profiles_file().exists());
    }

    #[test]
    fn reset_devuelve_el_defecto_con_los_hints_del_modelo() {
        let stores = Stores::new();
        let view = stores
            .run(&hinted_find, |sources| reset_profile(HINTED_ID, sources))
            .expect("restablece");
        assert_eq!(view.profile, hinted_defaults());
    }

    /// Una entrada con los metadatos de `hinted_find` en `models/o/r/m.gguf`.
    pub(super) fn downloaded_entry(stores: &Stores, origin: Origin) -> LibraryEntry {
        let path = stores.models_dir().join("o").join("r").join("m.gguf");
        LibraryEntry {
            id: path.to_string_lossy().into_owned(),
            origin,
            ..hinted_find(HINTED_ID).expect("entrada")
        }
    }

    fn view_of_entry(stores: &Stores, entry: &LibraryEntry) -> ProfileView {
        let find = |_: &str| Ok(entry.clone());
        stores
            .run(&find, |sources| get_profile(&entry.id, sources))
            .expect("perfil")
    }

    pub(super) fn temperature(value: f32) -> ProviderSampling {
        ProviderSampling {
            temperature: Some(value),
            ..ProviderSampling::default()
        }
    }

    pub(super) fn saved_with_temperature(temperature: f32) -> ModelProfile {
        ModelProfile {
            temperature,
            ..ModelProfile::default()
        }
    }

    /// Un modelo descargado con un perfil guardado (0.3) y 0.7 en la caché de HF.
    fn saved_and_cached() -> (Stores, LibraryEntry) {
        let stores = Stores::new();
        let entry = downloaded_entry(&stores, Origin::Local);
        stores.cache(&entry.id, "o/r", temperature(0.7));
        lock(&stores.profiles)
            .save(&entry.id, saved_with_temperature(0.3))
            .expect("guarda");
        (stores, entry)
    }

    #[test]
    fn get_sin_guardar_con_gguf_con_muestreo() {
        let stores = Stores::new();
        let mut entry = downloaded_entry(&stores, Origin::Local);
        entry.summary = Some(GgufSummary {
            sampling: temperature(0.6),
            ..summary(None, None, false)
        });
        let view = view_of_entry(&stores, &entry);
        assert!(!view.saved);
        assert_eq!(view.profile.temperature, 0.6);
        assert_eq!(view.provider.status, ProviderStatus::Gguf);
    }

    #[test]
    fn get_sin_guardar_con_cache_hf() {
        let stores = Stores::new();
        let entry = downloaded_entry(&stores, Origin::Local);
        let values = ProviderSampling {
            top_k: Some(20),
            ..ProviderSampling::default()
        };
        stores.cache(&entry.id, "o/r", values);
        let view = view_of_entry(&stores, &entry);
        assert_eq!(view.profile.top_k, 20);
        assert_eq!(view.provider.status, ProviderStatus::HuggingFace);
        assert_eq!(view.provider.repo.as_deref(), Some("o/r"));
    }

    #[test]
    fn get_pendiente_devuelve_valores_de_la_app() {
        let stores = Stores::new();
        let entry = downloaded_entry(&stores, Origin::Local);
        let view = view_of_entry(&stores, &entry);
        assert_eq!(view.provider.status, ProviderStatus::Pending);
        assert_eq!(view.profile, hinted_defaults());
    }

    #[test]
    fn get_guardado_no_se_pisa() {
        let (stores, entry) = saved_and_cached();
        let view = view_of_entry(&stores, &entry);
        assert!(view.saved);
        assert_eq!(view.profile.temperature, 0.3);
        assert_eq!(view.provider.values.temperature, Some(0.7));
    }

    #[test]
    fn reset_devuelve_defecto_con_proveedor() {
        let (stores, entry) = saved_and_cached();
        let find = |_: &str| Ok(entry.clone());
        let view = stores
            .run(&find, |sources| reset_profile(&entry.id, sources))
            .expect("restablece");
        assert!(!view.saved);
        assert_eq!(view.profile.temperature, 0.7);
        assert_eq!(stores.saved_profile(&entry.id), None);
    }

    #[test]
    fn get_referenciado_unavailable() {
        let stores = Stores::new();
        let entry = downloaded_entry(&stores, Origin::Referenced);
        stores.cache(&entry.id, "o/r", temperature(0.7));
        let view = view_of_entry(&stores, &entry);
        assert_eq!(view.provider.status, ProviderStatus::Unavailable);
        assert_eq!(view.profile, hinted_defaults());
    }

    #[test]
    fn entrada_y_perfil_usa_la_cache() {
        let stores = Stores::new();
        let entry = downloaded_entry(&stores, Origin::Local);
        stores.cache(&entry.id, "o/r", temperature(0.7));
        let find = |_: &str| Ok(entry.clone());
        let (_, profile) = stores
            .run(&find, |sources| entry_and_profile(&entry.id, sources))
            .expect("modelo conocido");
        assert_eq!(profile.temperature, 0.7);
    }

    #[test]
    fn save_valida_campos_nuevos() {
        let fixture = Fixture::new();
        let profile = ModelProfile {
            top_k: 1001,
            ..ModelProfile::default()
        };
        let errors = save(&fixture, &fixture.model_id, profile).expect("responde");
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].field, "top_k");
        assert!(!fixture.stores.profiles_file().exists());
    }

    #[test]
    fn json_profile_view_para_la_ui() {
        let view = ProfileView {
            profile: ModelProfile::default(),
            saved: false,
            provider: ProviderView {
                status: ProviderStatus::HuggingFace,
                repo: Some("o/r".to_owned()),
                values: ProviderSampling {
                    top_k: Some(20),
                    ..ProviderSampling::default()
                },
            },
        };
        assert_eq!(
            serde_json::to_value(view).expect("serializa"),
            json!({
                "profile": serde_json::to_value(ModelProfile::default()).expect("serializa"),
                "saved": false,
                "provider": {
                    "status": "hugging_face",
                    "repo": "o/r",
                    "values": {
                        "temperature": null,
                        "top_p": null,
                        "top_k": 20,
                        "min_p": null,
                        "repeat_penalty": null
                    }
                }
            })
        );
    }

    #[test]
    fn perfil_de_id_desconocido() {
        let fixture = Fixture::new();
        let profile = ModelProfile::default();
        let errors = [
            get(&fixture, "nada").expect_err("desconocido"),
            save(&fixture, "nada", profile).expect_err("desconocido"),
            reset(&fixture, "nada").expect_err("desconocido"),
        ];
        for error in errors {
            assert_eq!(ErrorPayload::from(error).code, "UnknownModel");
        }
        assert!(!fixture.stores.profiles_file().exists());
    }

    #[test]
    fn error_de_escritura_se_devuelve_como_io() {
        let fixture = Fixture::new();
        fs::create_dir(fixture.stores.base.path().join("profiles.json.tmp")).expect("bloquea");
        let error =
            save(&fixture, &fixture.model_id, ModelProfile::default()).expect_err("no escribe");
        assert!(matches!(error, LibraryError::Io(_)));
        assert!(
            lock(&fixture.stores.profiles)
                .get(&fixture.model_id)
                .is_none()
        );
    }

    // La UI (`ui/src/lib/server/types.ts`) espeja estas formas: si cambian, hay que actualizarla.
    #[test]
    fn json_perfil_para_la_ui() {
        let profile = ModelProfile {
            ctx_size: 4096,
            n_gpu_layers: GpuLayers::Exact(20),
            threads: Some(8),
            batch_size: 512,
            port: 9000,
            flash_attn: FlashAttn::On,
            chat_template: Some("chatml".to_owned()),
            temperature: 0.5,
            top_p: 0.25,
            top_k: 20,
            min_p: 0.125,
            repeat_penalty: 1.5,
        };
        assert_eq!(
            serde_json::to_value(profile).expect("serializa"),
            json!({
                "ctx_size": 4096,
                "n_gpu_layers": {"Exact": 20},
                "threads": 8,
                "batch_size": 512,
                "port": 9000,
                "flash_attn": "On",
                "chat_template": "chatml",
                "temperature": 0.5,
                "top_p": 0.25,
                "top_k": 20,
                "min_p": 0.125,
                "repeat_penalty": 1.5
            })
        );
    }

    #[test]
    fn json_perfil_desde_la_ui() {
        let profile: ModelProfile = serde_json::from_value(json!({
            "ctx_size": 4096,
            "n_gpu_layers": "All",
            "threads": null,
            "batch_size": 512,
            "port": 9000,
            "flash_attn": "Off",
            "chat_template": null,
            "temperature": 0.5,
            "top_p": 0.25,
            "top_k": 20,
            "min_p": 0.125,
            "repeat_penalty": 1.5
        }))
        .expect("deserializa");
        assert_eq!(profile.n_gpu_layers, GpuLayers::All);
        assert_eq!(profile.threads, None);
        assert_eq!(profile.flash_attn, FlashAttn::Off);
        assert_eq!(profile.chat_template, None);
        assert_eq!(profile.top_k, 20);
        assert_eq!(profile.min_p, 0.125);
        assert_eq!(profile.repeat_penalty, 1.5);
    }

    #[test]
    fn json_field_error_para_la_ui() {
        let error = FieldError {
            field: "top_p",
            reason: "debe estar entre 0 y 1".to_owned(),
        };
        assert_eq!(
            serde_json::to_string(&error).expect("serializa"),
            r#"{"field":"top_p","reason":"debe estar entre 0 y 1"}"#
        );
    }
}
