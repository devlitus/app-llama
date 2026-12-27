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

    /// Quita todas las rutas con una sola escritura; ninguna si no hay nada que quitar.
    pub fn remove_all(&mut self, paths: &[PathBuf]) -> io::Result<()> {
        let mut updated = self.index.clone();
        updated.references.retain(|known| !paths.contains(known));
        if updated == self.index {
            return Ok(());
        }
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

    fn store_with(dir: &Path, references: &[PathBuf]) -> IndexStore {
        let mut store = store_in(dir);
        for reference in references {
            store.add(reference).unwrap();
        }
        store
    }

    /// Con el temporal ocupado por una carpeta, cualquier escritura falla.
    fn block_writes(dir: &Path) {
        fs::create_dir(dir.join("library.json.tmp")).unwrap();
    }

    #[test]
    fn quitar_varias_referencias_de_una_vez() {
        let base = tempfile::tempdir().unwrap();
        let [p, q, r] = ["p.gguf", "q.gguf", "r.gguf"].map(|name| base.path().join(name));
        let mut store = store_with(base.path(), &[p.clone(), q.clone(), r.clone()]);
        store.remove_all(&[p, q]).unwrap();
        assert_eq!(store.index().references, vec![r.clone()]);
        assert_eq!(store_in(base.path()).index().references, vec![r]);
    }

    #[test]
    fn remove_all_sin_cambios_no_escribe() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_with(base.path(), &[base.path().join("p.gguf")]);
        block_writes(base.path());
        assert!(store.remove_all(&[base.path().join("otro.gguf")]).is_ok());
    }

    #[test]
    fn remove_all_con_fallo_no_cambia_la_memoria() {
        let base = tempfile::tempdir().unwrap();
        let kept = base.path().join("p.gguf");
        let mut store = store_with(base.path(), std::slice::from_ref(&kept));
        block_writes(base.path());
        assert!(store.remove_all(std::slice::from_ref(&kept)).is_err());
        assert_eq!(store.index().references, vec![kept]);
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
