//! Índice de modelos importados por referencia (`library.json`).
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::config::json_file;

const INDEX_FILE: &str = "library.json";
const SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LibraryIndex {
    pub schema: u32,
    pub references: Vec<PathBuf>,
}

impl Default for LibraryIndex {
    fn default() -> Self {
        Self {
            schema: SCHEMA_VERSION,
            references: Vec::new(),
        }
    }
}

/// No es seguro para escrituras concurrentes: el fichero temporal tiene nombre fijo.
pub struct IndexStore {
    local_data_dir: PathBuf,
    index: LibraryIndex,
}

impl IndexStore {
    pub fn load(local_data_dir: impl Into<PathBuf>) -> io::Result<Self> {
        let local_data_dir = local_data_dir.into();
        let index = json_file::load(&local_data_dir, INDEX_FILE, SCHEMA_VERSION)?;
        Ok(Self {
            local_data_dir,
            index,
        })
    }

    pub fn index(&self) -> &LibraryIndex {
        &self.index
    }

    pub fn add(&mut self, path: &Path) -> io::Result<()> {
        if self.index.references.iter().any(|known| known == path) {
            return Ok(());
        }
        let mut updated = self.index.clone();
        updated.references.push(path.to_path_buf());
        self.persist(updated)
    }

    pub fn remove(&mut self, path: &Path) -> io::Result<()> {
        let mut updated = self.index.clone();
        updated.references.retain(|known| known != path);
        self.persist(updated)
    }

    fn persist(&mut self, updated: LibraryIndex) -> io::Result<()> {
        json_file::save(&self.local_data_dir, INDEX_FILE, &updated)?;
        self.index = updated;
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

    fn store_in(dir: &Path) -> IndexStore {
        IndexStore::load(dir).unwrap()
    }

    #[test]
    fn indice_vacio_sin_fichero() {
        let base = tempfile::tempdir().unwrap();
        assert_eq!(
            store_in(base.path()).index().references,
            Vec::<PathBuf>::new()
        );
    }

    #[test]
    fn anadir_referencia_es_idempotente() {
        let base = tempfile::tempdir().unwrap();
        let model = base.path().join("fuera").join("m.gguf");
        let mut store = store_in(base.path());
        store.add(&model).unwrap();
        store.add(&model).unwrap();
        assert_eq!(store_in(base.path()).index().references, vec![model]);
    }

    #[test]
    fn quitar_referencia() {
        let base = tempfile::tempdir().unwrap();
        let first = base.path().join("p.gguf");
        let second = base.path().join("q.gguf");
        let mut store = store_in(base.path());
        store.add(&first).unwrap();
        store.add(&second).unwrap();
        store.remove(&first).unwrap();
        assert_eq!(store.index().references, vec![second.clone()]);
        assert_eq!(store_in(base.path()).index().references, vec![second]);
    }

    #[test]
    fn quitar_referencia_inexistente_no_cambia_nada() {
        let base = tempfile::tempdir().unwrap();
        let kept = base.path().join("p.gguf");
        let mut store = store_in(base.path());
        store.add(&kept).unwrap();
        store.remove(&base.path().join("otro.gguf")).unwrap();
        assert_eq!(store_in(base.path()).index().references, vec![kept]);
    }

    #[test]
    fn indice_ilegible_se_copia_a_bak() {
        let base = tempfile::tempdir().unwrap();
        fs::write(base.path().join("library.json"), b"{").unwrap();
        assert!(store_in(base.path()).index().references.is_empty());
        assert_eq!(
            fs::read(base.path().join("library.json.bak")).unwrap(),
            b"{"
        );
    }

    #[test]
    fn guardado_sin_temporal() {
        let base = tempfile::tempdir().unwrap();
        store_in(base.path())
            .add(&base.path().join("m.gguf"))
            .unwrap();
        assert!(base.path().join("library.json").is_file());
        assert!(!base.path().join("library.json.tmp").exists());
    }

    #[test]
    fn indice_bak_fallido_es_error() {
        let base = tempfile::tempdir().unwrap();
        corrupt_with_blocked_backup(base.path(), "library.json");
        assert!(IndexStore::load(base.path()).is_err());
        assert_still_corrupt(base.path(), "library.json");
    }
}
