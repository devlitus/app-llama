//! Persistencia de la cola de descargas en `downloads.json`.
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::error::DownloadError;
use super::model::{DownloadUnit, UnitState};
use crate::persist::write_atomic;

const QUEUE_FILE: &str = "downloads.json";
const TEMP_FILE: &str = "downloads.json.tmp";
const BACKUP_FILE: &str = "downloads.json.bak";
const SCHEMA_VERSION: u32 = 1;
const FIRST_ID: u64 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QueueFile {
    pub schema: u32,
    pub next_id: u64,
    pub units: Vec<DownloadUnit>,
}

impl Default for QueueFile {
    fn default() -> Self {
        Self {
            schema: SCHEMA_VERSION,
            next_id: FIRST_ID,
            units: Vec::new(),
        }
    }
}

pub trait QueuePersistence: Send + Sync {
    fn load(&self) -> Result<QueueFile, DownloadError>;
    fn save(&self, queue: &QueueFile) -> Result<(), DownloadError>;
}

/// No es seguro para escrituras concurrentes: el fichero temporal tiene nombre fijo.
pub struct JsonQueueStore {
    dir: PathBuf,
}

impl JsonQueueStore {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    fn back_up(&self, path: &Path) -> std::io::Result<()> {
        fs::copy(path, self.dir.join(BACKUP_FILE)).map(drop)
    }
}

/// Un `next_id` guardado a mano o desfasado no puede reutilizar el id de una unidad existente.
fn restore_next_id(queue: &mut QueueFile) {
    let max_id = queue.units.iter().map(|unit| unit.id.0).max().unwrap_or(0);
    queue.next_id = queue.next_id.max(max_id.saturating_add(1)).max(FIRST_ID);
}

/// Nada arranca solo tras un reinicio: lo que estaba en marcha o en espera queda en pausa.
fn restore_as_paused(queue: &mut QueueFile) {
    for unit in &mut queue.units {
        if matches!(
            unit.state,
            UnitState::Downloading | UnitState::Verifying | UnitState::Queued
        ) {
            unit.state = UnitState::Paused;
        }
    }
}

impl QueuePersistence for JsonQueueStore {
    /// Un fichero ausente equivale a la cola vacía. Uno ilegible (no UTF-8, no parseable o de
    /// otro `schema`) también, pero solo si se logra conservar como `.bak`. Si la copia falla,
    /// igual que ante cualquier otro fallo de lectura, se devuelve el error sin tocar nada:
    /// arrancar con la cola vacía dejaría que un `save` posterior destruya el original sin copia.
    fn load(&self) -> Result<QueueFile, DownloadError> {
        let path = self.dir.join(QUEUE_FILE);
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(QueueFile::default()),
            Err(error) => return Err(error.into()),
        };
        match serde_json::from_slice::<QueueFile>(&bytes) {
            Ok(mut queue) if queue.schema == SCHEMA_VERSION => {
                restore_as_paused(&mut queue);
                restore_next_id(&mut queue);
                Ok(queue)
            }
            _ => {
                self.back_up(&path)?;
                Ok(QueueFile::default())
            }
        }
    }

    fn save(&self, queue: &QueueFile) -> Result<(), DownloadError> {
        let json = serde_json::to_string_pretty(queue).map_err(std::io::Error::from)?;
        write_atomic(&self.dir, TEMP_FILE, QUEUE_FILE, json.as_bytes())?;
        Ok(())
    }
}

/// Almacén en memoria para los tests del gestor: guarda cada `save` y los cuenta.
#[cfg(test)]
#[derive(Default)]
pub struct RecordingStore {
    initial: QueueFile,
    saved: std::sync::Mutex<Vec<QueueFile>>,
}

#[cfg(test)]
impl RecordingStore {
    pub fn with_queue(initial: QueueFile) -> Self {
        Self {
            initial,
            saved: Default::default(),
        }
    }

    pub fn save_count(&self) -> usize {
        self.saved.lock().expect("registro de pruebas").len()
    }

    pub fn last_saved(&self) -> Option<QueueFile> {
        self.saved
            .lock()
            .expect("registro de pruebas")
            .last()
            .cloned()
    }
}

#[cfg(test)]
impl QueuePersistence for RecordingStore {
    fn load(&self) -> Result<QueueFile, DownloadError> {
        Ok(self.initial.clone())
    }

    fn save(&self, queue: &QueueFile) -> Result<(), DownloadError> {
        self.saved
            .lock()
            .expect("registro de pruebas")
            .push(queue.clone());
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::download::model::{DownloadId, FailureKind, FileSpec, FileStatus};
    use crate::download::test_support::hf_token;

    fn unit(id: u64, state: UnitState) -> DownloadUnit {
        DownloadUnit {
            id: DownloadId(id),
            repo_id: "owner/name".to_string(),
            revision: "main".to_string(),
            display_name: "m-Q4".to_string(),
            files: vec![FileSpec {
                relative_path: "m.gguf".to_string(),
                url: "https://huggingface.co/owner/name/resolve/main/m.gguf".to_string(),
                dest: PathBuf::from("models")
                    .join("owner")
                    .join("name")
                    .join("m.gguf"),
                expected_size: 10,
                sha256: Some("ab".repeat(32)),
                status: FileStatus::Pending,
            }],
            state,
            models_dir: None,
        }
    }

    fn queue(next_id: u64, states: Vec<UnitState>) -> QueueFile {
        let units = states
            .into_iter()
            .zip(1..)
            .map(|(state, id)| unit(id, state))
            .collect();
        QueueFile {
            schema: 1,
            next_id,
            units,
        }
    }

    #[test]
    fn guardar_y_cargar_ida_vuelta() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonQueueStore::new(dir.path());
        let saved = queue(
            7,
            vec![
                UnitState::Completed,
                UnitState::Failed(FailureKind::Network),
            ],
        );
        store.save(&saved).unwrap();
        assert_eq!(store.load().unwrap(), saved);
    }

    #[test]
    fn carga_unidad_sin_carpeta_base() {
        let dir = tempfile::tempdir().unwrap();
        let json = serde_json::json!({
            "schema": 1,
            "next_id": 2,
            "units": [{
                "id": 1,
                "repo_id": "owner/name",
                "revision": "main",
                "display_name": "m-Q4",
                "files": [],
                "state": "Completed",
            }],
        });
        std::fs::write(dir.path().join("downloads.json"), json.to_string()).unwrap();

        let loaded = JsonQueueStore::new(dir.path()).load().unwrap();

        assert_eq!(loaded.units[0].models_dir, None);
        assert!(!dir.path().join("downloads.json.bak").exists());
    }

    #[test]
    fn guarda_y_carga_la_carpeta_base() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonQueueStore::new(dir.path());
        let mut saved = queue(2, vec![UnitState::Completed]);
        saved.units[0].models_dir = Some(dir.path().join("m"));

        store.save(&saved).unwrap();

        assert_eq!(store.load().unwrap(), saved);
    }

    #[test]
    fn unidad_sin_base_no_escribe_la_clave() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonQueueStore::new(dir.path());

        store.save(&queue(2, vec![UnitState::Completed])).unwrap();

        let json = std::fs::read_to_string(dir.path().join("downloads.json")).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert!(parsed["units"][0].get("models_dir").is_none());
    }

    #[test]
    fn carga_normaliza_activos_a_paused() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonQueueStore::new(dir.path());
        store
            .save(&queue(
                5,
                vec![
                    UnitState::Downloading,
                    UnitState::Queued,
                    UnitState::Verifying,
                    UnitState::Completed,
                ],
            ))
            .unwrap();
        assert_eq!(
            store.load().unwrap(),
            queue(
                5,
                vec![
                    UnitState::Paused,
                    UnitState::Paused,
                    UnitState::Paused,
                    UnitState::Completed
                ]
            )
        );
    }

    fn load_with_ids(next_id: u64, ids: &[u64]) -> QueueFile {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonQueueStore::new(dir.path());
        let units = ids.iter().map(|id| unit(*id, UnitState::Paused)).collect();
        store
            .save(&QueueFile {
                schema: 1,
                next_id,
                units,
            })
            .unwrap();
        store.load().unwrap()
    }

    #[test]
    fn carga_ajusta_next_id_al_mayor_id() {
        assert_eq!(load_with_ids(2, &[1, 7]).next_id, 8);
    }

    #[test]
    fn carga_conserva_next_id_mayor() {
        assert_eq!(load_with_ids(10, &[1, 2]).next_id, 10);
    }

    #[test]
    fn carga_next_id_cero_sin_unidades() {
        assert_eq!(load_with_ids(0, &[]).next_id, 1);
    }

    #[test]
    fn carga_next_id_satura() {
        assert_eq!(load_with_ids(1, &[u64::MAX]).next_id, u64::MAX);
    }

    #[test]
    fn fichero_inexistente_cola_vacia() {
        let dir = tempfile::tempdir().unwrap();
        let loaded = JsonQueueStore::new(dir.path()).load().unwrap();
        assert_eq!(loaded, QueueFile::default());
        assert_eq!(loaded.next_id, 1);
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    fn assert_apartado(content: &[u8]) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("downloads.json"), content).unwrap();
        let loaded = JsonQueueStore::new(dir.path()).load().unwrap();
        assert_eq!(loaded, QueueFile::default());
        let backup = std::fs::read(dir.path().join("downloads.json.bak")).unwrap();
        assert_eq!(backup, content);
    }

    #[test]
    fn json_corrupto_se_aparta() {
        assert_apartado(b"{no json");
    }

    #[test]
    fn bytes_no_utf8_se_apartan() {
        assert_apartado(&[0xff, 0xfe, 0x00]);
    }

    #[test]
    fn schema_desconocido_se_aparta() {
        assert_apartado(br#"{"schema":99,"next_id":3,"units":[]}"#);
    }

    #[test]
    fn error_de_lectura_no_es_cola_vacia() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("downloads.json")).unwrap();
        let result = JsonQueueStore::new(dir.path()).load();
        assert!(matches!(result, Err(DownloadError::Io(_))));
        assert!(!dir.path().join("downloads.json.bak").exists());
    }

    #[test]
    fn bak_fallido_es_error() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("downloads.json"), b"{no json").unwrap();
        let backup = dir.path().join("downloads.json.bak");
        std::fs::create_dir(&backup).unwrap();
        std::fs::write(backup.join("resto"), "x").unwrap();
        let result = JsonQueueStore::new(dir.path()).load();
        assert!(matches!(result, Err(DownloadError::Io(_))));
        let original = std::fs::read(dir.path().join("downloads.json")).unwrap();
        assert_eq!(original, b"{no json");
    }

    #[test]
    fn guardado_atomico_no_deja_tmp() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonQueueStore::new(dir.path().join("a").join("b"));
        store.save(&queue(2, vec![UnitState::Paused])).unwrap();
        store.save(&queue(3, vec![UnitState::Paused])).unwrap();
        let target = dir.path().join("a").join("b");
        assert!(!target.join("downloads.json.tmp").exists());
        let json = std::fs::read_to_string(target.join("downloads.json")).unwrap();
        assert!(serde_json::from_str::<QueueFile>(&json).is_ok());
        assert_eq!(store.load().unwrap().next_id, 3);
    }

    #[test]
    fn almacen_en_memoria_cuenta_los_guardados() {
        let store = RecordingStore::with_queue(queue(4, vec![UnitState::Paused]));
        assert_eq!(store.load().unwrap().next_id, 4);
        store.save(&queue(5, vec![])).unwrap();
        assert_eq!(store.save_count(), 1);
        assert_eq!(store.last_saved().unwrap().next_id, 5);
    }

    #[test]
    fn no_persiste_token_ni_url_cdn() {
        let dir = tempfile::tempdir().unwrap();
        let token = hf_token('A');
        let store = JsonQueueStore::new(dir.path());
        store.save(&queue(2, vec![UnitState::Downloading])).unwrap();
        let json = std::fs::read_to_string(dir.path().join("downloads.json")).unwrap();
        assert!(!json.contains(token.expose()));
        assert!(!json.contains("cas-bridge"));
        assert!(!json.contains("Authorization"));
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        let file = parsed["units"][0]["files"][0].as_object().unwrap();
        let keys: std::collections::BTreeSet<&str> = file.keys().map(String::as_str).collect();
        assert_eq!(
            keys,
            [
                "relative_path",
                "url",
                "dest",
                "expected_size",
                "sha256",
                "status"
            ]
            .into_iter()
            .collect()
        );
        assert!(
            file["url"]
                .as_str()
                .unwrap()
                .starts_with("https://huggingface.co/")
        );
    }
}
