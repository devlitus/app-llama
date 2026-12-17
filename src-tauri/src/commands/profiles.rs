//! Comandos Tauri de los perfiles de ejecución por modelo.
use std::path::Path;
use std::sync::{Arc, Mutex};

use app_llama_core::config::{
    FieldError, MIN_CTX_SIZE, ModelHints, ModelProfile, ProfileStore, default_profile, validate,
};
use app_llama_core::gguf::GgufSummary;
use app_llama_core::library::{LibraryEntry, LibraryError};
use tauri::State;

use super::error::ErrorPayload;
use super::library::{LibraryAppState, lock, run_blocking};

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

fn hints_of(id: &str, find: FindEntry<'_>) -> Result<ModelHints, LibraryError> {
    Ok(hints_from_summary(find(id)?.summary.as_ref()))
}

fn entry_and_profile(
    id: &str,
    store: &Mutex<ProfileStore>,
    find: FindEntry<'_>,
) -> Result<(LibraryEntry, ModelProfile), LibraryError> {
    let entry = find(id)?;
    let hints = hints_from_summary(entry.summary.as_ref());
    let profile = lock(store).profile_for(id, &hints);
    Ok((entry, profile))
}

fn get_profile(
    id: &str,
    store: &Mutex<ProfileStore>,
    find: FindEntry<'_>,
) -> Result<ModelProfile, LibraryError> {
    Ok(entry_and_profile(id, store, find)?.1)
}

/// Con errores de validación no guarda nada y los devuelve; vacío significa guardado.
fn save_profile(
    id: &str,
    profile: ModelProfile,
    store: &Mutex<ProfileStore>,
    find: FindEntry<'_>,
) -> Result<Vec<FieldError>, LibraryError> {
    let hints = hints_of(id, find)?;
    if let Err(errors) = validate(&profile, &hints) {
        return Ok(errors);
    }
    lock(store).save(id, profile)?;
    Ok(Vec::new())
}

fn reset_profile(
    id: &str,
    store: &Mutex<ProfileStore>,
    find: FindEntry<'_>,
) -> Result<ModelProfile, LibraryError> {
    let hints = hints_of(id, find)?;
    lock(store).remove(id)?;
    Ok(default_profile(&hints))
}

/// El almacén va detrás de un `Mutex`: su fichero temporal tiene nombre fijo.
#[derive(Clone)]
pub struct ProfilesAppState {
    store: Arc<Mutex<ProfileStore>>,
    library: LibraryAppState,
}

impl ProfilesAppState {
    /// El modelo y el perfil con el que se lanza (el guardado o el defecto de sus hints).
    pub(super) fn entry_and_profile(
        &self,
        model_id: &str,
    ) -> Result<(LibraryEntry, ModelProfile), LibraryError> {
        entry_and_profile(model_id, &self.store, &|id| self.library.find_entry(id))
    }
}

pub fn production_state(
    local_data_dir: &Path,
    library: LibraryAppState,
) -> std::io::Result<ProfilesAppState> {
    Ok(ProfilesAppState {
        store: Arc::new(Mutex::new(ProfileStore::load(local_data_dir)?)),
        library,
    })
}

#[tauri::command]
pub async fn profile_get(
    state: State<'_, ProfilesAppState>,
    model_id: String,
) -> Result<ModelProfile, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || get_profile(&model_id, &state.store, &|id| state.library.find_entry(id)))
        .await
}

#[tauri::command]
pub async fn profile_save(
    state: State<'_, ProfilesAppState>,
    model_id: String,
    profile: ModelProfile,
) -> Result<Vec<FieldError>, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || {
        save_profile(&model_id, profile, &state.store, &|id| {
            state.library.find_entry(id)
        })
    })
    .await
}

#[tauri::command]
pub async fn profile_reset(
    state: State<'_, ProfilesAppState>,
    model_id: String,
) -> Result<ModelProfile, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || reset_profile(&model_id, &state.store, &|id| state.library.find_entry(id)))
        .await
}

#[cfg(test)]
mod tests {
    use super::super::library::find_entry_in;
    use super::*;
    use app_llama_core::config::{FlashAttn, GpuLayers, ModelProfile, ProviderSampling};
    use app_llama_core::gguf::GgufSummary;
    use app_llama_core::library::{IndexStore, ModelStatus, Origin};
    use serde_json::json;
    use std::fs;

    fn summary(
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

    /// Un directorio de modelos con un GGUF válido mínimo y el buscador de entradas
    /// de producción (`find_entry_in`), como hace `LibraryAppState::find_entry`.
    struct Fixture {
        base: tempfile::TempDir,
        store: Mutex<ProfileStore>,
        index: Mutex<IndexStore>,
        model_id: String,
    }

    impl Fixture {
        fn new() -> Self {
            let base = tempfile::tempdir().expect("tempdir");
            let model = base.path().join("models").join("a.gguf");
            fs::create_dir_all(model.parent().expect("padre")).expect("crea");
            let mut bytes = b"GGUF".to_vec();
            bytes.extend_from_slice(&3u32.to_le_bytes());
            bytes.extend_from_slice(&0u64.to_le_bytes());
            bytes.extend_from_slice(&0u64.to_le_bytes());
            fs::write(&model, bytes).expect("escribe");
            let store = Mutex::new(ProfileStore::load(base.path()).expect("almacén"));
            let index = Mutex::new(IndexStore::load(base.path()).expect("índice"));
            Self {
                model_id: model.to_string_lossy().into_owned(),
                base,
                store,
                index,
            }
        }

        fn find(&self, id: &str) -> Result<LibraryEntry, LibraryError> {
            find_entry_in(id, &self.base.path().join("models"), &self.index)
        }

        fn profiles_file(&self) -> std::path::PathBuf {
            self.base.path().join("profiles.json")
        }
    }

    fn default_for_fixture() -> ModelProfile {
        default_profile(&ModelHints::default())
    }

    fn get(fixture: &Fixture, id: &str) -> Result<ModelProfile, LibraryError> {
        get_profile(id, &fixture.store, &|id| fixture.find(id))
    }

    fn save(
        fixture: &Fixture,
        id: &str,
        profile: ModelProfile,
    ) -> Result<Vec<FieldError>, LibraryError> {
        save_profile(id, profile, &fixture.store, &|id| fixture.find(id))
    }

    fn reset(fixture: &Fixture, id: &str) -> Result<ModelProfile, LibraryError> {
        reset_profile(id, &fixture.store, &|id| fixture.find(id))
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
        let (entry, found) =
            entry_and_profile(&fixture.model_id, &fixture.store, &|id| fixture.find(id))
                .expect("modelo conocido");
        assert_eq!(entry.id, fixture.model_id);
        assert_eq!(found, profile);
    }

    #[test]
    fn entrada_y_perfil_de_id_desconocido() {
        let fixture = Fixture::new();
        let result = entry_and_profile("nada", &fixture.store, &|id| fixture.find(id));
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
        assert!(!fixture.profiles_file().exists());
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
        let reloaded = ProfileStore::load(fixture.base.path()).expect("recarga");
        assert_eq!(reloaded.get(&fixture.model_id), Some(profile.clone()));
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
        let reloaded = ProfileStore::load(fixture.base.path()).expect("recarga");
        assert_eq!(reloaded.get(&fixture.model_id), None);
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

    fn hinted_store() -> (tempfile::TempDir, Mutex<ProfileStore>) {
        let base = tempfile::tempdir().expect("tempdir");
        let store = Mutex::new(ProfileStore::load(base.path()).expect("almacén"));
        (base, store)
    }

    #[test]
    fn get_aplica_los_hints_del_modelo() {
        let (_base, store) = hinted_store();
        let profile = get_profile(HINTED_ID, &store, &hinted_find).expect("perfil");
        assert_eq!(profile, hinted_defaults());
        assert_eq!(profile.ctx_size, 8192);
        assert_eq!(profile.chat_template, None);
    }

    #[test]
    fn save_valida_contra_los_hints_del_modelo() {
        let (base, store) = hinted_store();
        let profile = ModelProfile {
            n_gpu_layers: GpuLayers::Exact(40),
            ..hinted_defaults()
        };
        let errors = save_profile(HINTED_ID, profile, &store, &hinted_find).expect("responde");
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].field, "n_gpu_layers");
        assert!(!base.path().join("profiles.json").exists());
    }

    #[test]
    fn reset_devuelve_el_defecto_con_los_hints_del_modelo() {
        let (_base, store) = hinted_store();
        let profile = reset_profile(HINTED_ID, &store, &hinted_find).expect("restablece");
        assert_eq!(profile, hinted_defaults());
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
        assert!(!fixture.profiles_file().exists());
    }

    #[test]
    fn error_de_escritura_se_devuelve_como_io() {
        let fixture = Fixture::new();
        fs::create_dir(fixture.base.path().join("profiles.json.tmp")).expect("bloquea");
        let error =
            save(&fixture, &fixture.model_id, ModelProfile::default()).expect_err("no escribe");
        assert!(matches!(error, LibraryError::Io(_)));
        assert!(
            fixture
                .store
                .lock()
                .expect("lock")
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
