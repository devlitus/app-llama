//! Comandos Tauri de la biblioteca de modelos GGUF.
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use app_llama_core::config::{SettingsError, SettingsStore, default_models_dir};
use app_llama_core::download::{DiskSpace, DownloadManager, Fs4DiskSpace};
use app_llama_core::library::{
    ImportFs, ImportMode, IndexStore, LibraryEntry, LibraryError, ModelStatus, ProgressStep,
    StdImportFs, delete_model, import_copy, import_reference, resolve_import_set, scan,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime, State};

use super::error::ErrorPayload;

impl From<LibraryError> for ErrorPayload {
    fn from(error: LibraryError) -> Self {
        Self {
            code: library_error_code(&error),
            message: library_error_message(&error),
        }
    }
}

fn library_error_code(error: &LibraryError) -> &'static str {
    match error {
        LibraryError::UnknownModel => "UnknownModel",
        LibraryError::OutsideModelsDir => "OutsideModelsDir",
        LibraryError::PartialDelete { .. } => "PartialDelete",
        LibraryError::MissingFile => "MissingFile",
        LibraryError::NotGgufFile => "NotGgufFile",
        LibraryError::AlreadyExists(_) => "AlreadyExists",
        LibraryError::AlreadyInLibrary => "AlreadyInLibrary",
        LibraryError::MissingShards(_) => "MissingShards",
        LibraryError::InsufficientSpace { .. } => "InsufficientSpace",
        LibraryError::ImportInProgress => "ImportInProgress",
        LibraryError::InvalidGguf(_) => "InvalidGguf",
        LibraryError::Settings(SettingsError::InvalidModelsDir(_)) => "InvalidModelsDir",
        LibraryError::Settings(SettingsError::Io(_)) => "Settings",
        LibraryError::Io(_) => "Io",
    }
}

/// Nunca incluye el detalle de los errores de E/S: podría arrastrar rutas del usuario.
fn library_error_message(error: &LibraryError) -> String {
    match error {
        LibraryError::Io(_) => "Error de acceso al disco".to_owned(),
        other => other.to_string(),
    }
}

const IMPORT_PROGRESS_EVENT: &str = "library://import-progress";
const IMPORT_PROGRESS_STEP_BYTES: u64 = 1024 * 1024;

/// Avance de una importación por copia, tal como lo ve la UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ImportProgressDto {
    pub copied: u64,
    pub total: u64,
}

/// Directorio de modelos vigente tal como lo ve la UI.
#[derive(Debug, Serialize)]
pub struct ModelsDirDto {
    pub path: String,
    pub is_default: bool,
}

fn models_dir_dto(models_dir: &Path, local_data_dir: &Path) -> ModelsDirDto {
    ModelsDirDto {
        path: models_dir.to_string_lossy().into_owned(),
        is_default: models_dir == default_models_dir(local_data_dir),
    }
}

pub(super) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn list_entries(models_dir: &Path, index: &Mutex<IndexStore>) -> Vec<LibraryEntry> {
    // Se escanea sobre una copia: recorrer el disco no debe retener el cerrojo del índice.
    let snapshot = lock(index).index().clone();
    scan(models_dir, &snapshot)
}

fn delete_entry(
    id: &str,
    models_dir: &Path,
    index: &Mutex<IndexStore>,
) -> Result<(), LibraryError> {
    delete_model(id, models_dir, &mut lock(index))
}

/// Resuelve el `id` con un escaneo nuevo: la UI nunca pasa rutas.
pub(super) fn find_entry_in(
    id: &str,
    models_dir: &Path,
    index: &Mutex<IndexStore>,
) -> Result<LibraryEntry, LibraryError> {
    list_entries(models_dir, index)
        .into_iter()
        .find(|entry| entry.id == id)
        .ok_or(LibraryError::UnknownModel)
}

fn reveal_path(
    id: &str,
    models_dir: &Path,
    index: &Mutex<IndexStore>,
) -> Result<PathBuf, LibraryError> {
    let entry = find_entry_in(id, models_dir, index)?;
    match (&entry.status, entry.files.into_iter().next()) {
        (ModelStatus::Missing, _) | (_, None) => Err(LibraryError::MissingFile),
        (_, Some(first)) => Ok(first),
    }
}

/// Guarda el ajuste y, solo si se ha guardado, avisa al gestor de descargas.
fn apply_models_dir(
    settings: &Mutex<SettingsStore>,
    local_data_dir: &Path,
    path: &Path,
    apply: impl FnOnce(PathBuf, Vec<PathBuf>),
) -> Result<ModelsDirDto, LibraryError> {
    let mut store = lock(settings);
    store.set_models_dir(path)?;
    let models_dir = store.models_dir();
    apply(models_dir.clone(), store.previous_models_dirs().to_vec());
    Ok(models_dir_dto(&models_dir, local_data_dir))
}

/// Importa el modelo y, en modo copia, avisa del avance. `emit` es informativo: no
/// puede hacer fallar la importación.
fn import_model(
    path: &Path,
    mode: ImportMode,
    models_dir: &Path,
    index: &Mutex<IndexStore>,
    disk: &dyn DiskSpace,
    fs: &dyn ImportFs,
    mut emit: impl FnMut(ImportProgressDto),
) -> Result<(), LibraryError> {
    let set = resolve_import_set(path)?;
    match mode {
        ImportMode::Copy => {
            let mut step = ProgressStep::new(IMPORT_PROGRESS_STEP_BYTES);
            import_copy(&set, models_dir, disk, fs, |copied, total| {
                if step.should_emit(copied, total) {
                    emit(ImportProgressDto { copied, total });
                }
            })
        }
        ImportMode::Reference => import_reference(&set, models_dir, &mut lock(index)),
    }
}

/// Una sola importación a la vez: sus temporales tienen nombre fijo.
#[derive(Clone, Default)]
struct ImportGate {
    busy: Arc<AtomicBool>,
}

impl ImportGate {
    /// `None` si ya hay una importación en curso.
    fn begin(&self) -> Option<ImportSlot> {
        self.busy
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
            .then(|| ImportSlot {
                busy: Arc::clone(&self.busy),
            })
    }
}

/// Reserva de la importación en curso: se libera al soltarse, también si la tarea
/// falla o entra en pánico.
struct ImportSlot {
    busy: Arc<AtomicBool>,
}

impl Drop for ImportSlot {
    fn drop(&mut self) {
        self.busy.store(false, Ordering::Release);
    }
}

/// El guardado de los ajustes y el del índice van detrás de un `Mutex`: sus
/// ficheros temporales tienen nombre fijo y dos escrituras simultáneas competirían.
#[derive(Clone)]
pub struct LibraryAppState {
    local_data_dir: Arc<PathBuf>,
    settings: Arc<Mutex<SettingsStore>>,
    index: Arc<Mutex<IndexStore>>,
    downloads: Arc<DownloadManager>,
    import_gate: ImportGate,
}

impl LibraryAppState {
    pub(super) fn models_dir(&self) -> PathBuf {
        lock(&self.settings).models_dir()
    }

    pub(crate) fn find_entry(&self, id: &str) -> Result<LibraryEntry, LibraryError> {
        find_entry_in(id, &self.models_dir(), &self.index)
    }

    /// El cambio de Ajustes, sin avisar al gestor de descargas.
    #[cfg(test)]
    pub(super) fn change_models_dir(&self, path: &Path) {
        lock(&self.settings)
            .set_models_dir(path)
            .expect("cambia el directorio");
    }
}

/// Un GGUF v3 válido sin tensores ni metadatos.
#[cfg(test)]
pub(super) fn write_minimal_gguf(path: &Path) {
    let mut bytes = b"GGUF".to_vec();
    bytes.extend_from_slice(&3u32.to_le_bytes());
    bytes.extend_from_slice(&0u64.to_le_bytes());
    bytes.extend_from_slice(&0u64.to_le_bytes());
    std::fs::create_dir_all(path.parent().expect("padre")).expect("crea");
    std::fs::write(path, bytes).expect("escribe");
}

pub fn production_state(
    local_data_dir: &Path,
    settings: SettingsStore,
    downloads: Arc<DownloadManager>,
) -> Result<LibraryAppState, LibraryError> {
    Ok(LibraryAppState {
        local_data_dir: Arc::new(local_data_dir.to_path_buf()),
        settings: Arc::new(Mutex::new(settings)),
        index: Arc::new(Mutex::new(IndexStore::load(local_data_dir)?)),
        downloads,
        import_gate: ImportGate::default(),
    })
}

pub(super) async fn run_blocking<T, F>(task: F) -> Result<T, ErrorPayload>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, LibraryError> + Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(task).await {
        Ok(result) => Ok(result?),
        Err(join_error) => Err(LibraryError::Io(io::Error::other(join_error)).into()),
    }
}

#[tauri::command]
pub async fn library_list(
    state: State<'_, LibraryAppState>,
) -> Result<Vec<LibraryEntry>, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || Ok(list_entries(&state.models_dir(), &state.index))).await
}

#[tauri::command]
pub async fn library_delete(
    state: State<'_, LibraryAppState>,
    id: String,
) -> Result<(), ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || delete_entry(&id, &state.models_dir(), &state.index)).await
}

#[tauri::command]
pub async fn library_reveal(
    state: State<'_, LibraryAppState>,
    id: String,
) -> Result<(), ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || {
        let path = reveal_path(&id, &state.models_dir(), &state.index)?;
        tauri_plugin_opener::reveal_item_in_dir(path).map_err(io::Error::other)?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn library_models_dir(
    state: State<'_, LibraryAppState>,
) -> Result<ModelsDirDto, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || Ok(models_dir_dto(&state.models_dir(), &state.local_data_dir))).await
}

#[tauri::command]
pub async fn library_set_models_dir(
    state: State<'_, LibraryAppState>,
    path: String,
) -> Result<ModelsDirDto, ErrorPayload> {
    let state = state.inner().clone();
    run_blocking(move || {
        apply_models_dir(
            &state.settings,
            &state.local_data_dir,
            Path::new(&path),
            |dir, previous| state.downloads.set_models_dir(dir, previous),
        )
    })
    .await
}

#[tauri::command]
pub async fn library_import<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, LibraryAppState>,
    path: String,
    mode: ImportMode,
) -> Result<(), ErrorPayload> {
    let state = state.inner().clone();
    let slot = state
        .import_gate
        .begin()
        .ok_or(LibraryError::ImportInProgress)?;
    run_blocking(move || {
        let _slot = slot;
        import_model(
            Path::new(&path),
            mode,
            &state.models_dir(),
            &state.index,
            &Fs4DiskSpace,
            &StdImportFs,
            |progress| {
                // Informativo: si el evento no llega, la importación sigue.
                let _ = app.emit(IMPORT_PROGRESS_EVENT, progress);
            },
        )
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use app_llama_core::config::ProviderSampling;
    use app_llama_core::gguf::{GgufError, GgufSummary, SplitMeta};
    use app_llama_core::library::Origin;
    use serde_json::json;
    use std::cell::RefCell;
    use std::fs;

    fn payload(error: LibraryError) -> ErrorPayload {
        ErrorPayload::from(error)
    }

    #[test]
    fn error_payload_library_codes() {
        let cases = [
            (LibraryError::UnknownModel, "UnknownModel"),
            (LibraryError::OutsideModelsDir, "OutsideModelsDir"),
            (
                LibraryError::PartialDelete { remaining: 1 },
                "PartialDelete",
            ),
            (LibraryError::MissingFile, "MissingFile"),
            (LibraryError::NotGgufFile, "NotGgufFile"),
            (
                LibraryError::AlreadyExists("m.gguf".to_owned()),
                "AlreadyExists",
            ),
            (LibraryError::AlreadyInLibrary, "AlreadyInLibrary"),
            (LibraryError::MissingShards(vec![2]), "MissingShards"),
            (
                LibraryError::InsufficientSpace {
                    needed: 2,
                    available: 1,
                },
                "InsufficientSpace",
            ),
            (LibraryError::ImportInProgress, "ImportInProgress"),
            (LibraryError::InvalidGguf(GgufError::NotGguf), "InvalidGguf"),
            (
                LibraryError::Settings(SettingsError::InvalidModelsDir("no existe")),
                "InvalidModelsDir",
            ),
            (
                LibraryError::Settings(SettingsError::Io(io::Error::other("x"))),
                "Settings",
            ),
            (LibraryError::Io(io::Error::other("x")), "Io"),
        ];
        for (error, code) in cases {
            let payload = payload(error);
            assert_eq!(payload.code, code);
            assert!(!payload.message.is_empty());
        }
    }

    #[test]
    fn error_payload_library_mensajes_literales() {
        assert_eq!(
            payload(LibraryError::Io(io::Error::other("x"))).message,
            "Error de acceso al disco"
        );
        assert_eq!(
            payload(LibraryError::UnknownModel).message,
            "el modelo no está en la biblioteca"
        );
    }

    #[test]
    fn error_payload_library_sin_detalle_de_io() {
        let errors = [
            LibraryError::Io(io::Error::other("C:\\secreto")),
            LibraryError::InvalidGguf(GgufError::Io(io::Error::other("C:\\secreto"))),
            LibraryError::Settings(SettingsError::Io(io::Error::other("C:\\secreto"))),
        ];
        for error in errors {
            let json = serde_json::to_string(&payload(error)).expect("serializa");
            assert!(!json.contains("secreto"));
        }
    }

    fn full_summary() -> GgufSummary {
        GgufSummary {
            version: 3,
            architecture: Some("llama".to_owned()),
            name: Some("Llama".to_owned()),
            context_length: Some(4096),
            block_count: Some(32),
            parameter_count: 7_241_732_096,
            size_label: Some("7B".to_owned()),
            quantization: Some("Q4_K_M".to_owned()),
            chat_template: Some("{{x}}".to_owned()),
            split: Some(SplitMeta {
                no: 0,
                count: 2,
                tensors_count: 10,
            }),
            tensor_count: 291,
            sampling: ProviderSampling::default(),
        }
    }

    fn entry(status: ModelStatus) -> LibraryEntry {
        LibraryEntry {
            id: "m-00001-of-00002.gguf".to_owned(),
            display_name: "m".to_owned(),
            origin: Origin::Local,
            files: vec![
                PathBuf::from("m-00001-of-00002.gguf"),
                PathBuf::from("m-00002-of-00002.gguf"),
            ],
            total_bytes: 60,
            shards: 2,
            summary: Some(full_summary()),
            status,
        }
    }

    // La UI (`ui/src/lib/library/types.ts`) espeja estas formas: si cambian, hay que actualizarla.
    #[test]
    fn json_library_entry_para_la_ui() {
        assert_eq!(
            serde_json::to_value(entry(ModelStatus::Ready)).expect("serializa"),
            json!({
                "id": "m-00001-of-00002.gguf",
                "display_name": "m",
                "origin": "Local",
                "files": ["m-00001-of-00002.gguf", "m-00002-of-00002.gguf"],
                "total_bytes": 60,
                "shards": 2,
                "summary": {
                    "version": 3,
                    "architecture": "llama",
                    "name": "Llama",
                    "context_length": 4096,
                    "block_count": 32,
                    "parameter_count": 7_241_732_096_u64,
                    "size_label": "7B",
                    "quantization": "Q4_K_M",
                    "chat_template": "{{x}}",
                    "split": {"no": 0, "count": 2, "tensors_count": 10},
                    "tensor_count": 291
                },
                "status": "Ready"
            })
        );
    }

    #[test]
    fn json_library_status_con_datos() {
        let cases = [
            (
                ModelStatus::Incomplete { missing: vec![2] },
                json!({"Incomplete": {"missing": [2]}}),
            ),
            (
                ModelStatus::Invalid {
                    reason: "fichero truncado".to_owned(),
                },
                json!({"Invalid": {"reason": "fichero truncado"}}),
            ),
            (ModelStatus::Missing, json!("Missing")),
        ];
        for (status, expected) in cases {
            assert_eq!(serde_json::to_value(status).expect("serializa"), expected);
        }
    }

    #[test]
    fn json_models_dir_para_la_ui() {
        let dto = ModelsDirDto {
            path: "C:\\m".to_owned(),
            is_default: true,
        };
        assert_eq!(
            serde_json::to_string(&dto).expect("serializa"),
            r#"{"path":"C:\\m","is_default":true}"#
        );
    }

    #[test]
    fn models_dir_por_defecto_se_marca_como_tal() {
        let base = tempfile::tempdir().expect("tempdir");
        let dto = models_dir_dto(&base.path().join("models"), base.path());
        assert_eq!(dto.path, base.path().join("models").to_string_lossy());
        assert!(dto.is_default);
    }

    #[test]
    fn models_dir_elegido_no_es_el_de_por_defecto() {
        let base = tempfile::tempdir().expect("tempdir");
        let chosen = base.path().join("otro");
        let dto = models_dir_dto(&chosen, base.path());
        assert_eq!(dto.path, chosen.to_string_lossy());
        assert!(!dto.is_default);
    }

    fn settings_in(base: &Path) -> Mutex<SettingsStore> {
        Mutex::new(SettingsStore::load(base).expect("ajustes"))
    }

    fn index_in(base: &Path) -> Mutex<IndexStore> {
        Mutex::new(IndexStore::load(base).expect("índice"))
    }

    #[test]
    fn set_models_dir_invalido_no_cambia_el_gestor() {
        let base = tempfile::tempdir().expect("tempdir");
        let settings = settings_in(base.path());
        let applied = RefCell::new(Vec::new());
        let result = apply_models_dir(
            &settings,
            base.path(),
            &base.path().join("no-existe"),
            |dir, previous| applied.borrow_mut().push((dir, previous)),
        );
        let payload = ErrorPayload::from(result.expect_err("se rechaza"));
        assert_eq!(payload.code, "InvalidModelsDir");
        assert!(applied.borrow().is_empty());
        assert_eq!(lock(&settings).models_dir(), base.path().join("models"));
        assert!(!base.path().join("settings.json").exists());
    }

    #[test]
    fn set_models_dir_valido_guarda_y_actualiza_el_gestor() {
        let base = tempfile::tempdir().expect("tempdir");
        let chosen = base.path().join("elegido");
        fs::create_dir(&chosen).expect("crea");
        let settings = settings_in(base.path());
        let applied = RefCell::new(Vec::new());
        let dto = apply_models_dir(&settings, base.path(), &chosen, |dir, previous| {
            applied.borrow_mut().push((dir, previous))
        })
        .expect("se acepta");
        assert_eq!(
            *applied.borrow(),
            vec![(chosen.clone(), vec![base.path().join("models")])]
        );
        assert_eq!(dto.path, chosen.to_string_lossy());
        assert!(!dto.is_default);
        assert_eq!(
            SettingsStore::load(base.path())
                .expect("recarga")
                .models_dir(),
            chosen
        );
    }

    fn write_invalid_gguf(path: &Path) {
        fs::create_dir_all(path.parent().expect("padre")).expect("crea");
        fs::write(path, [0u8; 64]).expect("escribe");
    }

    fn only_entry_id(models_dir: &Path, index: &Mutex<IndexStore>) -> String {
        let entries = list_entries(models_dir, index);
        assert_eq!(entries.len(), 1);
        entries[0].id.clone()
    }

    #[test]
    fn listar_devuelve_los_modelos_del_directorio() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        write_invalid_gguf(&models.join("a.gguf"));
        let index = index_in(base.path());
        let entries = list_entries(&models, &index);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].display_name, "a");
    }

    #[test]
    fn borrar_por_id_elimina_el_modelo_local() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        let file = models.join("org").join("repo").join("a.gguf");
        write_invalid_gguf(&file);
        let index = index_in(base.path());
        let id = only_entry_id(&models, &index);
        delete_entry(&id, &models, &index).expect("borra");
        assert!(!file.exists());
        assert!(models.is_dir());
    }

    #[test]
    fn borrar_id_desconocido_no_toca_ficheros() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        write_invalid_gguf(&models.join("a.gguf"));
        let outside = base.path().join("fuera.gguf");
        write_invalid_gguf(&outside);
        let index = index_in(base.path());
        let error = delete_entry(&outside.to_string_lossy(), &models, &index)
            .expect_err("no está en el escaneo");
        assert_eq!(ErrorPayload::from(error).code, "UnknownModel");
        assert!(outside.exists());
        assert!(models.join("a.gguf").exists());
    }

    #[test]
    fn borrar_referencia_la_quita_del_indice_y_conserva_el_fichero() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        fs::create_dir(&models).expect("crea");
        let external = base.path().join("externo").join("r.gguf");
        write_invalid_gguf(&external);
        let index = index_in(base.path());
        lock(&index).add(&external).expect("añade");
        let id = only_entry_id(&models, &index);
        delete_entry(&id, &models, &index).expect("quita");
        assert!(external.exists());
        assert!(lock(&index).index().references.is_empty());
    }

    #[test]
    fn revelar_devuelve_el_primer_fichero() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        let file = models.join("a.gguf");
        write_invalid_gguf(&file);
        let index = index_in(base.path());
        let id = only_entry_id(&models, &index);
        assert_eq!(reveal_path(&id, &models, &index).expect("ruta"), file);
    }

    #[test]
    fn buscar_entrada_devuelve_el_modelo_con_ese_id() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        write_invalid_gguf(&models.join("a.gguf"));
        write_invalid_gguf(&models.join("b.gguf"));
        let index = index_in(base.path());
        let id = list_entries(&models, &index)
            .into_iter()
            .find(|entry| entry.display_name == "b")
            .expect("b")
            .id;
        let entry = find_entry_in(&id, &models, &index).expect("entrada");
        assert_eq!(entry.id, id);
        assert_eq!(entry.display_name, "b");
    }

    #[test]
    fn buscar_entrada_desconocida_es_unknown_model() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        write_invalid_gguf(&models.join("a.gguf"));
        let index = index_in(base.path());
        let error = find_entry_in("nada", &models, &index).expect_err("desconocido");
        assert!(matches!(error, LibraryError::UnknownModel));
    }

    #[test]
    fn revelar_id_desconocido_es_unknown_model() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        fs::create_dir(&models).expect("crea");
        let index = index_in(base.path());
        let error = reveal_path("nada", &models, &index).expect_err("desconocido");
        assert!(matches!(error, LibraryError::UnknownModel));
    }

    #[test]
    fn revelar_referencia_desaparecida_es_missing_file() {
        let base = tempfile::tempdir().expect("tempdir");
        let models = base.path().join("models");
        fs::create_dir(&models).expect("crea");
        let index = index_in(base.path());
        lock(&index)
            .add(&base.path().join("ya-no-existe.gguf"))
            .expect("añade");
        let id = only_entry_id(&models, &index);
        let error = reveal_path(&id, &models, &index).expect_err("falta el fichero");
        assert!(matches!(error, LibraryError::MissingFile));
    }

    struct FixedDisk(u64);

    impl DiskSpace for FixedDisk {
        fn available(&self, _path: &Path) -> io::Result<u64> {
            Ok(self.0)
        }
    }

    const GIB: u64 = 1024 * 1024 * 1024;
    const MIB: u64 = 1024 * 1024;

    /// Cabecera GGUF v3 sin tensores ni metadatos, rellena hasta `len` bytes.
    fn write_valid_gguf(path: &Path, len: u64) {
        write_minimal_gguf(path);
        let file = fs::OpenOptions::new().write(true).open(path).expect("abre");
        file.set_len(len).expect("rellena");
    }

    fn run_import(
        path: &Path,
        mode: ImportMode,
        base: &Path,
        disk: &dyn DiskSpace,
    ) -> (Result<(), LibraryError>, Vec<ImportProgressDto>) {
        let index = index_in(base);
        let events = RefCell::new(Vec::new());
        let result = import_model(
            path,
            mode,
            &base.join("models"),
            &index,
            disk,
            &StdImportFs,
            |progress| events.borrow_mut().push(progress),
        );
        (result, events.into_inner())
    }

    #[test]
    fn json_import_progress_para_la_ui() {
        let dto = ImportProgressDto {
            copied: 50,
            total: 100,
        };
        assert_eq!(
            serde_json::to_value(dto).expect("serializa"),
            json!({"copied": 50, "total": 100})
        );
    }

    #[test]
    fn json_modo_de_importacion_desde_la_ui() {
        let copy: ImportMode = serde_json::from_value(json!("copy")).expect("copy");
        let reference: ImportMode = serde_json::from_value(json!("reference")).expect("reference");
        assert_eq!(copy, ImportMode::Copy);
        assert_eq!(reference, ImportMode::Reference);
    }

    #[test]
    fn segunda_importacion_concurrente_se_rechaza() {
        let gate = ImportGate::default();
        let first = gate.begin();
        assert!(first.is_some());
        assert!(gate.begin().is_none());
    }

    #[test]
    fn reserva_se_libera_al_soltarse() {
        let gate = ImportGate::default();
        drop(gate.begin().expect("primera"));
        assert!(gate.begin().is_some());
    }

    #[test]
    fn reserva_se_libera_si_la_tarea_entra_en_panico() {
        let gate = ImportGate::default();
        let slot = gate.begin().expect("primera");
        let task = std::thread::spawn(move || {
            let _slot = slot;
            panic!("fallo simulado");
        });
        assert!(task.join().is_err());
        assert!(gate.begin().is_some());
    }

    #[test]
    fn la_reserva_se_comparte_entre_clones_del_estado() {
        let gate = ImportGate::default();
        let other = gate.clone();
        let _slot = gate.begin().expect("primera");
        assert!(other.begin().is_none());
    }

    #[test]
    fn importar_copiando_emite_progreso_hasta_el_final() {
        let base = tempfile::tempdir().expect("tempdir");
        let source = base.path().join("externo").join("m.gguf");
        write_valid_gguf(&source, 3 * MIB);
        let (result, events) =
            run_import(&source, ImportMode::Copy, base.path(), &FixedDisk(4 * GIB));
        result.expect("importa");
        let last = events.last().expect("hay eventos");
        assert_eq!(
            serde_json::to_value(last).expect("serializa"),
            json!({"copied": 3_145_728, "total": 3_145_728})
        );
        assert!(
            events
                .windows(2)
                .all(|pair| pair[0].copied < pair[1].copied)
        );
        assert!(events.len() <= 4);
        assert!(base.path().join("models/imported/m.gguf").is_file());
    }

    #[test]
    fn importar_por_referencia_no_emite_ni_copia() {
        let base = tempfile::tempdir().expect("tempdir");
        let source = base.path().join("externo").join("m.gguf");
        write_valid_gguf(&source, 2 * MIB);
        let (result, events) = run_import(
            &source,
            ImportMode::Reference,
            base.path(),
            &FixedDisk(4 * GIB),
        );
        result.expect("referencia");
        assert!(events.is_empty());
        assert!(!base.path().join("models/imported").exists());
        let index = index_in(base.path());
        assert_eq!(list_entries(&base.path().join("models"), &index).len(), 1);
    }

    #[test]
    fn importar_sin_espacio_no_emite_ni_copia() {
        let base = tempfile::tempdir().expect("tempdir");
        let source = base.path().join("externo").join("m.gguf");
        write_valid_gguf(&source, MIB);
        let (result, events) = run_import(&source, ImportMode::Copy, base.path(), &FixedDisk(GIB));
        let error = result.expect_err("sin espacio");
        assert_eq!(ErrorPayload::from(error).code, "InsufficientSpace");
        assert!(events.is_empty());
        assert!(!base.path().join("models/imported/m.gguf").exists());
    }

    #[test]
    fn importar_fichero_invalido_se_rechaza() {
        let base = tempfile::tempdir().expect("tempdir");
        let source = base.path().join("externo").join("m.gguf");
        write_invalid_gguf(&source);
        let (result, events) =
            run_import(&source, ImportMode::Copy, base.path(), &FixedDisk(4 * GIB));
        let payload = ErrorPayload::from(result.expect_err("inválido"));
        assert_eq!(payload.code, "InvalidGguf");
        assert!(events.is_empty());
    }
}
