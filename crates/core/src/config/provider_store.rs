//! Caché persistente de los valores del proveedor consultados a Hugging Face
//! (`provider_defaults.json`).
use std::collections::BTreeMap;
use std::io;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::json_file;
use super::provider::ProviderSampling;

const PROVIDER_DEFAULTS_FILE: &str = "provider_defaults.json";
const SCHEMA_VERSION: u32 = 1;

/// Lo consultado para un modelo; `values` vacío significa «consultado, sin ajustes».
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CachedDefaults {
    pub repo: String,
    pub values: ProviderSampling,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct ProviderDefaultsFile {
    schema: u32,
    entries: BTreeMap<String, CachedDefaults>,
}

impl Default for ProviderDefaultsFile {
    fn default() -> Self {
        Self {
            schema: SCHEMA_VERSION,
            entries: BTreeMap::new(),
        }
    }
}

/// No es seguro para escrituras concurrentes: el fichero temporal tiene nombre fijo.
pub struct ProviderDefaultsStore {
    local_data_dir: PathBuf,
    file: ProviderDefaultsFile,
}

impl ProviderDefaultsStore {
    pub fn load(local_data_dir: impl Into<PathBuf>) -> io::Result<Self> {
        let local_data_dir = local_data_dir.into();
        let file = json_file::load(&local_data_dir, PROVIDER_DEFAULTS_FILE, SCHEMA_VERSION)?;
        Ok(Self {
            local_data_dir,
            file,
        })
    }

    pub fn get(&self, model_id: &str) -> Option<CachedDefaults> {
        self.file.entries.get(model_id).cloned()
    }

    pub fn put(&mut self, model_id: &str, entry: CachedDefaults) -> io::Result<()> {
        let mut updated = self.file.clone();
        updated.entries.insert(model_id.to_string(), entry);
        self.persist(updated)
    }

    pub fn remove(&mut self, model_id: &str) -> io::Result<()> {
        let mut updated = self.file.clone();
        updated.entries.remove(model_id);
        self.persist(updated)
    }

    fn persist(&mut self, updated: ProviderDefaultsFile) -> io::Result<()> {
        json_file::save(&self.local_data_dir, PROVIDER_DEFAULTS_FILE, &updated)?;
        self.file = updated;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::config::json_file::test_support::{
        assert_still_corrupt, corrupt_with_blocked_backup,
    };

    fn cached(repo: &str, temperature: f32) -> CachedDefaults {
        CachedDefaults {
            repo: repo.to_string(),
            values: ProviderSampling {
                temperature: Some(temperature),
                ..ProviderSampling::default()
            },
        }
    }

    #[test]
    fn store_sin_fichero_esta_vacio() {
        let base = tempfile::tempdir().unwrap();
        let store = ProviderDefaultsStore::load(base.path()).unwrap();
        assert_eq!(store.get("m"), None);
    }

    #[test]
    fn store_put_persiste_y_recarga() {
        let base = tempfile::tempdir().unwrap();
        let entry = cached("o/r", 0.7);
        let mut store = ProviderDefaultsStore::load(base.path()).unwrap();
        store.put("m", entry.clone()).unwrap();
        let reloaded = ProviderDefaultsStore::load(base.path()).unwrap();
        assert_eq!(reloaded.get("m"), Some(entry));
    }

    #[test]
    fn store_remove_borra_la_entrada() {
        let base = tempfile::tempdir().unwrap();
        let mut store = ProviderDefaultsStore::load(base.path()).unwrap();
        store.put("m", cached("o/r", 0.7)).unwrap();
        store.remove("m").unwrap();
        let reloaded = ProviderDefaultsStore::load(base.path()).unwrap();
        assert_eq!(reloaded.get("m"), None);
    }

    #[test]
    fn store_fichero_corrupto() {
        let base = tempfile::tempdir().unwrap();
        fs::write(base.path().join("provider_defaults.json"), b"{").unwrap();
        let store = ProviderDefaultsStore::load(base.path()).unwrap();
        assert_eq!(store.get("m"), None);
        let backup = fs::read(base.path().join("provider_defaults.json.bak")).unwrap();
        assert_eq!(backup, b"{");
    }

    #[test]
    fn provider_store_bak_fallido_es_error() {
        let base = tempfile::tempdir().unwrap();
        corrupt_with_blocked_backup(base.path(), "provider_defaults.json");
        assert!(ProviderDefaultsStore::load(base.path()).is_err());
        assert_still_corrupt(base.path(), "provider_defaults.json");
    }
}
