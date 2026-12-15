//! Gestor de la cola de descargas: alta de unidades y consulta de su estado.
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex as StdMutex, PoisonError, RwLock};

use reqwest::Url;
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

use super::auth::TokenProvider;
use super::clock::Clock;
use super::disk::DiskSpace;
use super::error::DownloadError;
use super::events::{DownloadSnapshot, EventSink};
use super::model::{DownloadId, DownloadUnit, FileSpec, FileStatus, UnitState};
use super::paths::safe_join;
use super::request::UnitRequest;
use super::retry::Sleeper;
use super::runner::run_unit;
use super::split::{display_name, validate_parts};
use super::store::{QueueFile, QueuePersistence};
use super::transfer::HttpFetcher;
use crate::hf::url::resolve_url;

mod cleanup;
mod orders;

/// Todo lo que el gestor necesita del exterior, inyectado para poder probarlo.
pub struct ManagerDeps {
    pub fetcher: Arc<HttpFetcher>,
    pub clock: Arc<dyn Clock>,
    pub sleeper: Arc<dyn Sleeper>,
    pub disk: Arc<dyn DiskSpace>,
    pub tokens: Arc<dyn TokenProvider>,
    pub store: Arc<dyn QueuePersistence>,
    pub sink: Arc<dyn EventSink>,
    /// Directorio inicial de modelos. El vigente lo fija
    /// `DownloadManager::set_models_dir` y solo afecta a las altas posteriores.
    pub models_dir: PathBuf,
    /// Carpetas de modelos anteriores registradas en los ajustes: en ellas aún
    /// puede haber unidades encoladas cuyos ficheros hay que poder borrar.
    pub previous_models_dirs: Vec<PathBuf>,
    pub hf_base_url: Url,
    pub max_active: usize,
}

/// Una ejecución lanzada: el token que la cancela y su tarea, para que quien la
/// cancele pueda esperar a que termine. La toma (`take`) la orden que la espera.
struct ActiveRun {
    cancel: CancellationToken,
    handle: Option<JoinHandle<()>>,
}

/// Unidad sobre la que actúa una orden: `start_waiting` no la lanza mientras
/// dure, aunque esté en `Queued` y sin ejecución. Al soltarse deja de estar reservada.
struct Reservation<'a> {
    reserved: &'a StdMutex<HashSet<DownloadId>>,
    id: DownloadId,
}

impl Drop for Reservation<'_> {
    fn drop(&mut self) {
        self.reserved
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.id);
    }
}

struct QueueState {
    units: Vec<DownloadUnit>,
    next_id: u64,
    version: u64,
    /// Unidades con una ejecución lanzada.
    active: HashMap<DownloadId, ActiveRun>,
}

impl QueueState {
    fn to_file(&self) -> QueueFile {
        QueueFile {
            next_id: self.next_id,
            units: self.units.clone(),
            ..QueueFile::default()
        }
    }

    fn unit(&self, id: DownloadId) -> Result<&DownloadUnit, DownloadError> {
        self.units
            .iter()
            .find(|unit| unit.id == id)
            .ok_or(DownloadError::UnknownDownload)
    }

    fn unit_mut(&mut self, id: DownloadId) -> Result<&mut DownloadUnit, DownloadError> {
        self.units
            .iter_mut()
            .find(|unit| unit.id == id)
            .ok_or(DownloadError::UnknownDownload)
    }

    /// La `Queued` de menor id que aún no tiene ejecución lanzada.
    fn next_waiting(&self, reserved: &HashSet<DownloadId>) -> Option<DownloadId> {
        self.units
            .iter()
            .filter(|unit| {
                unit.state == UnitState::Queued
                    && !self.active.contains_key(&unit.id)
                    && !reserved.contains(&unit.id)
            })
            .map(|unit| unit.id)
            .min()
    }
}

pub struct DownloadManager {
    pub(super) deps: ManagerDeps,
    // El cerrojo se mantiene durante `save`: las escrituras del almacén deben ir serializadas.
    queue: Mutex<QueueState>,
    /// Las órdenes del usuario se ejecutan de una en una: algunas esperan a una
    /// tarea y borran ficheros, y no deben solaparse con otra orden.
    orders: Mutex<()>,
    /// Unidades con una orden en curso. Cerrojo `std`: solo se toma un instante,
    /// nunca a través de un `await`, y siempre después del de la cola.
    reserved: StdMutex<HashSet<DownloadId>>,
    /// Carpetas de modelos: parten de `ManagerDeps` y solo las cambia
    /// `set_models_dir`. Cerrojo `std` tomado un instante, sin `await`.
    models_dirs: RwLock<ModelsDirs>,
}

/// La carpeta de modelos vigente y las anteriores, tal como las dan los ajustes.
struct ModelsDirs {
    current: PathBuf,
    previous: Vec<PathBuf>,
}

impl DownloadManager {
    pub fn new(deps: ManagerDeps) -> Result<Arc<Self>, DownloadError> {
        let saved = deps.store.load()?;
        let queue = QueueState {
            units: saved.units,
            next_id: saved.next_id,
            version: 0,
            active: HashMap::new(),
        };
        Ok(Arc::new(Self {
            models_dirs: RwLock::new(ModelsDirs {
                current: deps.models_dir.clone(),
                previous: deps.previous_models_dirs.clone(),
            }),
            deps,
            queue: Mutex::new(queue),
            orders: Mutex::new(()),
            reserved: StdMutex::new(HashSet::new()),
        }))
    }

    /// Las descargas que se encolen a partir de ahora van a `current`. Las
    /// unidades ya encoladas conservan su destino, que es absoluto y está
    /// persistido. `previous` es la lista completa de los ajustes, su única
    /// fuente: el gestor no la recalcula.
    pub fn set_models_dir(&self, current: PathBuf, previous: Vec<PathBuf>) {
        *self
            .models_dirs
            .write()
            .unwrap_or_else(PoisonError::into_inner) = ModelsDirs { current, previous };
    }

    fn models_dir(&self) -> PathBuf {
        self.models_dirs
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .current
            .clone()
    }

    /// Carpetas donde se pueden borrar ficheros de unidades: la vigente y las anteriores.
    fn cleanup_dirs(&self) -> Vec<PathBuf> {
        let dirs = self
            .models_dirs
            .read()
            .unwrap_or_else(PoisonError::into_inner);
        std::iter::once(&dirs.current)
            .chain(&dirs.previous)
            .cloned()
            .collect()
    }

    pub async fn list(&self) -> Vec<DownloadSnapshot> {
        let queue = self.queue.lock().await;
        queue
            .units
            .iter()
            .map(|unit| DownloadSnapshot::of(unit, queue.version))
            .collect()
    }

    pub async fn enqueue(
        self: &Arc<Self>,
        request: UnitRequest,
    ) -> Result<DownloadId, DownloadError> {
        // Una sola lectura: destinos y base salen de la misma carpeta aunque
        // `set_models_dir` corra a la vez.
        let models_dir = self.models_dir();
        let files = self.build_files(&request, &models_dir)?;
        reject_repeated_destinations(&files)?;
        reject_conflicting_finals(&files)?;
        let mut queue = self.queue.lock().await;
        reject_taken_destinations(&queue.units, &files)?;
        let unit = DownloadUnit {
            id: DownloadId(queue.next_id),
            repo_id: request.repo().as_str().to_owned(),
            revision: request.revision().to_owned(),
            display_name: display_name(&request.parts()[0].relative_path),
            files,
            state: UnitState::Queued,
            models_dir: Some(models_dir),
        };
        let id = unit.id;
        self.append_and_persist(&mut queue, unit)?;
        self.start_waiting(&mut queue);
        Ok(id)
    }

    /// Lanza las unidades en cola, por orden de id, mientras quede hueco.
    fn start_waiting(self: &Arc<Self>, queue: &mut QueueState) {
        while queue.active.len() < self.deps.max_active {
            let Some(id) = queue.next_waiting(&self.reserved_ids()) else {
                break;
            };
            let cancel = CancellationToken::new();
            let handle = tokio::spawn(run_unit(Arc::clone(self), id, cancel.clone()));
            queue.active.insert(
                id,
                ActiveRun {
                    cancel,
                    handle: Some(handle),
                },
            );
        }
    }

    fn reserved_ids(&self) -> HashSet<DownloadId> {
        self.reserved
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// Reserva `id`. Se llama con el cerrojo de la cola tomado, para que la
    /// reserva y la consulta de `active` sean atómicas frente a `start_waiting`.
    fn reserve(&self, id: DownloadId) -> Reservation<'_> {
        self.reserved
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(id);
        Reservation {
            reserved: &self.reserved,
            id,
        }
    }

    /// Libera el hueco de una ejecución terminada y arranca la siguiente.
    pub(super) async fn finish_run(self: &Arc<Self>, id: DownloadId) {
        let mut queue = self.queue.lock().await;
        queue.active.remove(&id);
        self.start_waiting(&mut queue);
    }

    pub(super) async fn unit(&self, id: DownloadId) -> Result<DownloadUnit, DownloadError> {
        let queue = self.queue.lock().await;
        queue.unit(id).cloned()
    }

    /// Cambia el estado de una unidad si la tabla de transiciones lo permite.
    /// Se persiste y se emite siempre, con los estados de sus ficheros. Si el
    /// guardado falla, el nuevo estado sigue en memoria y se devuelve el error.
    pub(super) async fn transition(
        &self,
        id: DownloadId,
        to: UnitState,
    ) -> Result<(), DownloadError> {
        let mut queue = self.queue.lock().await;
        self.transition_locked(&mut queue, id, to)
    }

    /// Pasa a `Downloading` salvo que la orden de parar la ejecución ya haya
    /// llegado. `stop_run` cancela el token con este mismo cerrojo tomado, así
    /// que la comprobación y el cambio de estado son atómicos.
    pub(super) async fn start_downloading(
        &self,
        id: DownloadId,
        cancel: &CancellationToken,
    ) -> Result<(), DownloadError> {
        let mut queue = self.queue.lock().await;
        if cancel.is_cancelled() {
            return Err(DownloadError::Cancelled);
        }
        self.transition_locked(&mut queue, id, UnitState::Downloading)
    }

    fn transition_locked(
        &self,
        queue: &mut QueueState,
        id: DownloadId,
        to: UnitState,
    ) -> Result<(), DownloadError> {
        let unit = queue.unit_mut(id)?;
        if !unit.state.can_transition(&to) {
            return Err(DownloadError::InvalidTransition);
        }
        unit.state = to;
        let changed = unit.clone();
        queue.version += 1;
        let saved = self.deps.store.save(&queue.to_file());
        self.deps
            .sink
            .state(&DownloadSnapshot::of(&changed, queue.version));
        saved
    }

    /// Anota el estado de un fichero. Se persiste con el siguiente cambio de
    /// estado de la unidad, nunca por sí solo.
    pub(super) async fn mark_file(&self, id: DownloadId, index: usize, status: FileStatus) {
        let mut queue = self.queue.lock().await;
        if let Some(file) = queue
            .unit_mut(id)
            .ok()
            .and_then(|unit| unit.files.get_mut(index))
        {
            file.status = status;
        }
    }

    fn build_files(
        &self,
        request: &UnitRequest,
        models_dir: &Path,
    ) -> Result<Vec<FileSpec>, DownloadError> {
        let paths: Vec<&str> = request
            .parts()
            .iter()
            .map(|part| part.relative_path.as_str())
            .collect();
        validate_parts(&paths)?;
        let repo_dir = request
            .repo()
            .as_str()
            .split('/')
            .fold(models_dir.to_path_buf(), |dir, segment| dir.join(segment));
        request
            .parts()
            .iter()
            .map(|part| {
                let dest = safe_join(&repo_dir, &part.relative_path)?;
                let url = resolve_url(
                    &self.deps.hf_base_url,
                    request.repo(),
                    request.revision(),
                    &part.relative_path,
                )
                .ok_or(DownloadError::UnsafePath)?;
                Ok(FileSpec {
                    relative_path: part.relative_path.clone(),
                    url: url.into(),
                    dest,
                    expected_size: part.size,
                    sha256: part.sha256.clone(),
                    status: FileStatus::Pending,
                })
            })
            .collect()
    }

    /// Añade la unidad, la persiste y emite su estado. Si no se puede guardar,
    /// la cola queda como estaba.
    fn append_and_persist(
        &self,
        queue: &mut QueueState,
        unit: DownloadUnit,
    ) -> Result<(), DownloadError> {
        queue.units.push(unit);
        queue.next_id += 1;
        queue.version += 1;
        if let Err(error) = self.deps.store.save(&queue.to_file()) {
            queue.units.pop();
            queue.next_id -= 1;
            queue.version -= 1;
            return Err(error);
        }
        if let Some(unit) = queue.units.last() {
            self.deps
                .sink
                .state(&DownloadSnapshot::of(unit, queue.version));
        }
        Ok(())
    }
}

/// Clave de comparación de un destino: Windows y macOS no distinguen
/// mayúsculas y Windows ignora los puntos y espacios finales de cada nombre.
/// Se pasa a mayúsculas carácter a carácter, como NTFS, porque `to_lowercase`
/// distingue `ς` de `σ` según la posición y NTFS los trata como el mismo.
/// No normaliza NFC/NFD: limitación aceptada en el plan 006 (los nombres de HF
/// son ASCII) para no añadir una dependencia.
pub(super) fn dest_key(path: &Path) -> String {
    path.components()
        .map(|component| {
            component
                .as_os_str()
                .to_string_lossy()
                .chars()
                .flat_map(char::to_uppercase)
                .collect::<String>()
                .trim_end_matches(['.', ' '])
                .to_owned()
        })
        .collect::<Vec<_>>()
        .join("/")
}

/// Defensa en profundidad: con `validate_parts` y `safe_join` hoy no se alcanza,
/// porque las partes de un split comparten prefijo exacto y difieren en el índice.
fn reject_repeated_destinations(files: &[FileSpec]) -> Result<(), DownloadError> {
    let mut seen = HashSet::new();
    if files.iter().all(|file| seen.insert(dest_key(&file.dest))) {
        Ok(())
    } else {
        Err(DownloadError::AlreadyQueued)
    }
}

fn reject_taken_destinations(
    units: &[DownloadUnit],
    files: &[FileSpec],
) -> Result<(), DownloadError> {
    let taken: HashSet<String> = units
        .iter()
        .filter(|unit| unit.state.blocks_destination())
        .flat_map(|unit| &unit.files)
        .map(|file| dest_key(&file.dest))
        .collect();
    if files
        .iter()
        .any(|file| taken.contains(&dest_key(&file.dest)))
    {
        Err(DownloadError::AlreadyQueued)
    } else {
        Ok(())
    }
}

/// Un final con otro tamaño no es el fichero esperado y no se pisa. Con el
/// tamaño esperado queda como candidato a `Preexisting`: se verifica al ejecutar.
fn reject_conflicting_finals(files: &[FileSpec]) -> Result<(), DownloadError> {
    for file in files {
        match fs::metadata(&file.dest) {
            Ok(metadata) if metadata.len() != file.expected_size => {
                return Err(DownloadError::DestinationExists);
            }
            Ok(_) => {}
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};

    use reqwest::Url;

    use super::*;
    use crate::download::events::RecordingSink;
    use crate::download::request::PartRequest;
    use crate::download::test_support::FakeTokens;
    use crate::download::{
        DownloadUnit, FailureKind, FakeClock, FakeDiskSpace, FakeSleeper, FileSpec, FileStatus,
        HttpFetcher, QueueFile, RecordingStore, UnitState,
    };
    use crate::hf::RepoId;

    const MIB: u64 = 1024 * 1024;
    const REVISION: &str = "9217f5db79a29953eb74d5343926648285ec7e67";

    struct Harness {
        dir: tempfile::TempDir,
        store: Arc<RecordingStore>,
        sink: Arc<RecordingSink>,
        manager: Arc<DownloadManager>,
    }

    impl Harness {
        fn new() -> Self {
            Self::with_queue(|_| QueueFile::default())
        }

        /// Cola que ya trae una unidad en `state` con los destinos de `relative`.
        fn with_unit(relative: &[&str], state: UnitState) -> Self {
            Self::with_queue(|models_dir| {
                let dests: Vec<PathBuf> = relative
                    .iter()
                    .map(|path| repo_dir(models_dir).join(path))
                    .collect();
                QueueFile {
                    schema: 1,
                    next_id: 2,
                    units: vec![unit_with(1, &dests, state)],
                }
            })
        }

        fn with_queue(queue: impl FnOnce(&Path) -> QueueFile) -> Self {
            let dir = tempfile::tempdir().unwrap();
            let store = Arc::new(RecordingStore::with_queue(queue(dir.path())));
            let sink = Arc::new(RecordingSink::default());
            let deps = deps(dir.path(), store.clone(), sink.clone());
            let manager = DownloadManager::new(deps).unwrap();
            Self {
                dir,
                store,
                sink,
                manager,
            }
        }

        fn dest(&self, relative: &str) -> PathBuf {
            repo_dir(self.dir.path()).join(relative)
        }

        async fn enqueue(&self, paths: &[&str]) -> Result<DownloadId, DownloadError> {
            self.manager.enqueue(request(paths, MIB)).await
        }
    }

    fn deps(
        models_dir: &Path,
        store: Arc<dyn QueuePersistence>,
        sink: Arc<RecordingSink>,
    ) -> ManagerDeps {
        ManagerDeps {
            fetcher: Arc::new(HttpFetcher::new(reqwest::Client::new(), None)),
            clock: Arc::new(FakeClock::new()),
            sleeper: Arc::new(FakeSleeper::new()),
            disk: Arc::new(FakeDiskSpace(Some(u64::MAX))),
            tokens: Arc::new(FakeTokens::new(None)),
            store,
            sink,
            models_dir: models_dir.to_path_buf(),
            previous_models_dirs: Vec::new(),
            hf_base_url: Url::parse("https://huggingface.co").unwrap(),
            // Sin planificador: estos tests solo miran el alta, no la ejecución.
            max_active: 0,
        }
    }

    /// Falla en el primer guardado y acepta los siguientes.
    #[derive(Default)]
    struct FailingSaveStore {
        failed_once: AtomicBool,
    }

    impl QueuePersistence for FailingSaveStore {
        fn load(&self) -> Result<QueueFile, DownloadError> {
            Ok(QueueFile::default())
        }

        fn save(&self, _queue: &QueueFile) -> Result<(), DownloadError> {
            if self.failed_once.swap(true, Ordering::SeqCst) {
                Ok(())
            } else {
                Err(DownloadError::Io(std::io::Error::other("disco lleno")))
            }
        }
    }

    fn repo_dir(models_dir: &Path) -> PathBuf {
        models_dir.join("org").join("model")
    }

    fn request(paths: &[&str], size: u64) -> UnitRequest {
        let parts = paths
            .iter()
            .map(|path| PartRequest {
                relative_path: (*path).to_string(),
                size,
                sha256: None,
            })
            .collect();
        UnitRequest::new(
            RepoId::parse("org/model").unwrap(),
            REVISION.to_string(),
            parts,
        )
        .expect("petición válida")
    }

    fn unit_with(id: u64, dests: &[PathBuf], state: UnitState) -> DownloadUnit {
        DownloadUnit {
            id: DownloadId(id),
            repo_id: "org/model".to_string(),
            revision: REVISION.to_string(),
            display_name: "m".to_string(),
            files: dests
                .iter()
                .map(|dest| FileSpec {
                    relative_path: "m.gguf".to_string(),
                    url: "https://huggingface.co/x".to_string(),
                    dest: dest.clone(),
                    expected_size: MIB,
                    sha256: None,
                    status: FileStatus::Pending,
                })
                .collect(),
            state,
            models_dir: None,
        }
    }

    #[tokio::test]
    async fn enqueue_crea_unidad_queued() {
        let h = Harness::new();
        let id = h.enqueue(&["m.gguf"]).await.unwrap();
        assert_eq!(id, DownloadId(1));
        let states = h.sink.states();
        assert_eq!(states.len(), 1);
        assert_eq!(states[0].state, UnitState::Queued);
        assert_eq!(h.manager.list().await.len(), 1);
        assert_eq!(h.store.save_count(), 1);
    }

    #[tokio::test]
    async fn enqueue_ids_crecientes() {
        let h = Harness::new();
        assert_eq!(h.enqueue(&["a.gguf"]).await.unwrap(), DownloadId(1));
        assert_eq!(h.enqueue(&["b.gguf"]).await.unwrap(), DownloadId(2));
        assert_eq!(h.store.last_saved().unwrap().next_id, 3);
    }

    #[tokio::test]
    async fn enqueue_dividido_una_unidad() {
        let h = Harness::new();
        h.enqueue(&[
            "m-00001-of-00003.gguf",
            "m-00002-of-00003.gguf",
            "m-00003-of-00003.gguf",
        ])
        .await
        .unwrap();
        let units = h.manager.list().await;
        assert_eq!(units.len(), 1);
        assert_eq!(units[0].files.len(), 3);
        assert_eq!(units[0].total_bytes, 3145728);
        assert_eq!(units[0].display_name, "m");
    }

    #[tokio::test]
    async fn enqueue_split_incompleto() {
        let h = Harness::new();
        let result = h
            .enqueue(&["m-00001-of-00003.gguf", "m-00003-of-00003.gguf"])
            .await;
        assert!(matches!(result, Err(DownloadError::IncompleteSplit)));
        assert!(h.manager.list().await.is_empty());
        assert_eq!(h.store.save_count(), 0);
    }

    #[tokio::test]
    async fn enqueue_ruta_insegura() {
        let h = Harness::new();
        let result = h.enqueue(&["../x.gguf"]).await;
        assert!(matches!(result, Err(DownloadError::UnsafePath)));
        assert_eq!(h.store.save_count(), 0);
    }

    #[tokio::test]
    async fn enqueue_duplicado_rechazado() {
        let h = Harness::new();
        h.enqueue(&["m.gguf"]).await.unwrap();
        let result = h.enqueue(&["m.gguf"]).await;
        assert!(matches!(result, Err(DownloadError::AlreadyQueued)));
    }

    #[tokio::test]
    async fn enqueue_duplicado_mayusculas_rechazado() {
        let h = Harness::new();
        h.enqueue(&["Q4/M.gguf"]).await.unwrap();
        let result = h.enqueue(&["q4/m.GGUF"]).await;
        assert!(matches!(result, Err(DownloadError::AlreadyQueued)));
    }

    #[tokio::test]
    async fn enqueue_punto_o_espacio_final_es_ruta_insegura() {
        let h = Harness::new();
        h.enqueue(&["Q4/m.gguf"]).await.unwrap();
        let con_punto = h.enqueue(&["Q4./m.gguf"]).await;
        assert!(matches!(con_punto, Err(DownloadError::UnsafePath)));
        let con_espacio = h.enqueue(&["Q4 /m.gguf"]).await;
        assert!(matches!(con_espacio, Err(DownloadError::UnsafePath)));
        assert_eq!(h.store.save_count(), 1);
    }

    #[test]
    fn dest_key_normaliza() {
        let keys: Vec<String> = ["a/B.gguf", "A/b.gguf.", "a /b.gguf "]
            .iter()
            .map(|path| dest_key(Path::new(path)))
            .collect();
        assert_eq!(keys[0], "A/B.GGUF");
        assert_eq!(keys[1], keys[0]);
        assert_eq!(keys[2], keys[0]);
    }

    #[test]
    fn dest_key_sigma_final() {
        for path in ["QΣ/m.gguf", "qσ/m.gguf", "qς/m.gguf"] {
            assert_eq!(dest_key(Path::new(path)), "QΣ/M.GGUF");
        }
        assert_eq!(
            dest_key(Path::new("mΣ-1.gguf")),
            dest_key(Path::new("mσ-1.gguf"))
        );
    }

    #[test]
    fn rechaza_destinos_repetidos_en_la_misma_unidad() {
        let unit = unit_with(
            1,
            &[PathBuf::from("x/Q4/m.gguf"), PathBuf::from("x/q4/M.GGUF")],
            UnitState::Queued,
        );
        let result = reject_repeated_destinations(&unit.files);
        assert!(matches!(result, Err(DownloadError::AlreadyQueued)));
    }

    #[test]
    fn acepta_destinos_distintos_en_la_misma_unidad() {
        let unit = unit_with(
            1,
            &[
                PathBuf::from("x/m-00001-of-00002.gguf"),
                PathBuf::from("x/m-00002-of-00002.gguf"),
            ],
            UnitState::Queued,
        );
        assert!(reject_repeated_destinations(&unit.files).is_ok());
    }

    #[test]
    fn unit_de_solo_lectura() {
        let queue = QueueState {
            units: vec![
                unit_with(1, &[PathBuf::from("a.gguf")], UnitState::Queued),
                unit_with(2, &[PathBuf::from("b.gguf")], UnitState::Paused),
            ],
            next_id: 3,
            version: 0,
            active: HashMap::new(),
        };
        let found = queue.unit(DownloadId(2)).unwrap();
        assert_eq!(found.id, DownloadId(2));
        assert_eq!(found.state, UnitState::Paused);
        assert_eq!(found.files[0].dest, PathBuf::from("b.gguf"));
        assert!(matches!(
            queue.unit(DownloadId(9)),
            Err(DownloadError::UnknownDownload)
        ));
    }

    #[tokio::test]
    async fn enqueue_duplicado_sigma_rechazado() {
        let h = Harness::with_unit(&["QΣ/m.gguf"], UnitState::Queued);
        let result = h.enqueue(&["qσ/m.gguf"]).await;
        assert!(matches!(result, Err(DownloadError::AlreadyQueued)));
    }

    #[tokio::test]
    async fn enqueue_tras_completed_permitido() {
        let h = Harness::with_unit(&["m.gguf"], UnitState::Completed);
        assert!(h.enqueue(&["m.gguf"]).await.is_ok());
    }

    #[tokio::test]
    async fn enqueue_rechaza_destino_de_unidad_fallida() {
        let h = Harness::with_unit(
            &["Q4/m-00001-of-00002.gguf", "Q4/m-00002-of-00002.gguf"],
            UnitState::Failed(FailureKind::Network),
        );
        let result = h
            .enqueue(&["Q4/m-00001-of-00002.gguf", "Q4/m-00002-of-00002.gguf"])
            .await;
        assert!(matches!(result, Err(DownloadError::AlreadyQueued)));
        assert_eq!(h.manager.list().await.len(), 1);
        assert_eq!(h.store.save_count(), 0);
    }

    #[tokio::test]
    async fn enqueue_rechaza_destino_fallido_con_otra_grafia() {
        let h = Harness::with_unit(&["Q4/m.gguf"], UnitState::Failed(FailureKind::Network));
        let result = h.enqueue(&["q4/M.gguf"]).await;
        assert!(matches!(result, Err(DownloadError::AlreadyQueued)));
    }

    #[tokio::test]
    async fn enqueue_tras_cancelled_permitido() {
        let h = Harness::with_unit(&["m.gguf"], UnitState::Cancelled);
        assert!(h.enqueue(&["m.gguf"]).await.is_ok());
    }

    #[tokio::test]
    async fn enqueue_final_otro_tamano() {
        let h = Harness::new();
        let dest = h.dest("m.gguf");
        fs::create_dir_all(dest.parent().unwrap()).unwrap();
        fs::write(&dest, [0u8; 10]).unwrap();
        let result = h.manager.enqueue(request(&["m.gguf"], 20)).await;
        assert!(matches!(result, Err(DownloadError::DestinationExists)));
        assert_eq!(fs::read(&dest).unwrap(), vec![0u8; 10]);
        assert_eq!(h.store.save_count(), 0);
    }

    #[tokio::test]
    async fn enqueue_final_mismo_tamano_candidato() {
        let h = Harness::new();
        let dest = h.dest("m.gguf");
        fs::create_dir_all(dest.parent().unwrap()).unwrap();
        fs::write(&dest, [0u8; 20]).unwrap();
        h.manager.enqueue(request(&["m.gguf"], 20)).await.unwrap();
        assert_eq!(h.manager.list().await.len(), 1);
        assert_eq!(fs::read(&dest).unwrap().len(), 20);
        let saved = h.store.last_saved().unwrap();
        assert_eq!(saved.units[0].files[0].status, FileStatus::Pending);
    }

    #[tokio::test]
    async fn enqueue_destino_por_repo() {
        let h = Harness::new();
        h.enqueue(&["Q8_0/m.gguf"]).await.unwrap();
        let saved = h.store.last_saved().unwrap();
        assert_eq!(
            saved.units[0].files[0].dest,
            h.dir
                .path()
                .join("org")
                .join("model")
                .join("Q8_0")
                .join("m.gguf")
        );
    }

    #[tokio::test]
    async fn snapshot_version_crece() {
        let h = Harness::new();
        h.enqueue(&["a.gguf"]).await.unwrap();
        h.enqueue(&["b.gguf"]).await.unwrap();
        let versions: Vec<u64> = h.sink.states().iter().map(|s| s.version).collect();
        assert_eq!(versions.len(), 2);
        assert!(versions[0] < versions[1]);
        assert_eq!(h.manager.list().await[0].version, versions[1]);
    }

    #[tokio::test]
    async fn enqueue_revierte_si_falla_el_guardado() {
        let dir = tempfile::tempdir().unwrap();
        let sink = Arc::new(RecordingSink::default());
        let store = Arc::new(FailingSaveStore::default());
        let manager = DownloadManager::new(deps(dir.path(), store, sink.clone())).unwrap();
        let result = manager.enqueue(request(&["m.gguf"], MIB)).await;
        assert!(matches!(result, Err(DownloadError::Io(_))));
        assert!(manager.list().await.is_empty());
        assert!(sink.states().is_empty());

        let id = manager.enqueue(request(&["m.gguf"], MIB)).await.unwrap();
        assert_eq!(id, DownloadId(1));
        let states = sink.states();
        assert_eq!(states.len(), 1);
        assert_eq!(states[0].version, 1);
    }

    #[tokio::test]
    async fn enqueue_url_usa_revision() {
        let h = Harness::new();
        h.enqueue(&["m.gguf"]).await.unwrap();
        let saved = h.store.last_saved().unwrap();
        assert!(
            saved.units[0].files[0]
                .url
                .contains(&format!("/resolve/{REVISION}/"))
        );
    }

    fn saved_dest(h: &Harness, unit_index: usize) -> PathBuf {
        h.store.last_saved().unwrap().units[unit_index].files[0]
            .dest
            .clone()
    }

    #[tokio::test]
    async fn enqueue_usa_el_directorio_nuevo() {
        let h = Harness::new();
        let other = tempfile::tempdir().unwrap();
        h.manager
            .set_models_dir(other.path().to_path_buf(), vec![h.dir.path().to_path_buf()]);
        h.enqueue(&["Q8_0/m.gguf"]).await.unwrap();
        assert_eq!(
            saved_dest(&h, 0),
            other
                .path()
                .join("org")
                .join("model")
                .join("Q8_0")
                .join("m.gguf")
        );
    }

    #[tokio::test]
    async fn cambiar_directorio_no_toca_unidades_existentes() {
        let h = Harness::new();
        h.enqueue(&["antes.gguf"]).await.unwrap();
        let other = tempfile::tempdir().unwrap();
        h.manager
            .set_models_dir(other.path().to_path_buf(), vec![h.dir.path().to_path_buf()]);
        let kept = h.dest("antes.gguf");

        assert_eq!(saved_dest(&h, 0), kept);
        h.enqueue(&["despues.gguf"]).await.unwrap();
        let saved = h.store.last_saved().unwrap();
        assert_eq!(saved.units[0].files[0].dest, kept);
        assert_eq!(
            saved.units[1].files[0].dest,
            other.path().join("org").join("model").join("despues.gguf")
        );
        assert_eq!(h.manager.list().await.len(), 2);
    }

    #[tokio::test]
    async fn enqueue_guarda_la_carpeta_base() {
        let h = Harness::new();
        h.enqueue(&["m.gguf"]).await.unwrap();
        assert_eq!(
            h.store.last_saved().unwrap().units[0].models_dir,
            Some(h.dir.path().to_path_buf())
        );
    }

    #[tokio::test]
    async fn enqueue_tras_cambio_guarda_la_nueva_base() {
        let h = Harness::new();
        let other = tempfile::tempdir().unwrap();
        h.manager
            .set_models_dir(other.path().to_path_buf(), vec![h.dir.path().to_path_buf()]);
        h.enqueue(&["m.gguf"]).await.unwrap();
        let unit = h.store.last_saved().unwrap().units.remove(0);
        assert_eq!(unit.models_dir, Some(other.path().to_path_buf()));
        assert_eq!(unit.files[0].dest, repo_dir(other.path()).join("m.gguf"));
    }

    #[tokio::test]
    async fn enqueue_sin_cambio_usa_el_inicial() {
        let h = Harness::new();
        h.enqueue(&["m.gguf"]).await.unwrap();
        assert_eq!(saved_dest(&h, 0), h.dest("m.gguf"));
    }

    #[tokio::test]
    async fn start_downloading_con_token_cancelado() {
        let h = Harness::with_unit(&["m.gguf"], UnitState::Queued);
        let cancel = CancellationToken::new();
        cancel.cancel();

        let result = h.manager.start_downloading(DownloadId(1), &cancel).await;

        assert!(matches!(result, Err(DownloadError::Cancelled)));
        assert_eq!(h.manager.list().await[0].state, UnitState::Queued);
        assert_eq!(h.sink.states(), Vec::new());
        assert_eq!(h.store.save_count(), 0);
    }

    #[tokio::test]
    async fn start_downloading_sin_cancelar() {
        let h = Harness::with_unit(&["m.gguf"], UnitState::Queued);
        let cancel = CancellationToken::new();

        h.manager
            .start_downloading(DownloadId(1), &cancel)
            .await
            .unwrap();

        assert_eq!(h.manager.list().await[0].state, UnitState::Downloading);
        let emitted: Vec<UnitState> = h.sink.states().into_iter().map(|s| s.state).collect();
        assert_eq!(emitted, vec![UnitState::Downloading]);
        assert_eq!(h.store.save_count(), 1);
    }
}
