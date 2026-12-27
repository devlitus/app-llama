//! Persistencia JSON; comparte `persist::write_atomic` con `runtime/state.rs` y `download/store.rs`.
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::persist;

/// Un fichero ausente equivale a `T::default()`. Uno ilegible (no UTF-8, no parseable o de otro
/// `schema`) también, pero se conserva como `<name>.bak`. Cualquier otro fallo de lectura se
/// devuelve sin tocar nada: tratarlo como valor por defecto dejaría que un `save` posterior
/// destruya el fichero. Por lo mismo, si la copia `.bak` falla se devuelve su error.
pub fn load<T: DeserializeOwned + Default>(dir: &Path, name: &str, schema: u32) -> io::Result<T> {
    let path = dir.join(name);
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(T::default()),
        Err(error) => return Err(error),
    };
    match parse_with_schema(&bytes, schema) {
        Some(value) => Ok(value),
        None => {
            back_up(&path, dir, name)?;
            Ok(T::default())
        }
    }
}

/// Escribe a `<name>.tmp` y renombra: el fichero final nunca queda a medias.
pub fn save<T: Serialize>(dir: &Path, name: &str, value: &T) -> io::Result<()> {
    let json = serde_json::to_string_pretty(value).map_err(io::Error::from)?;
    persist::write_atomic(dir, &format!("{name}.tmp"), name, json.as_bytes())
}

fn parse_with_schema<T: DeserializeOwned>(bytes: &[u8], schema: u32) -> Option<T> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    if value.get("schema")?.as_u64()? != u64::from(schema) {
        return None;
    }
    serde_json::from_value(value).ok()
}

// La copia es lo único que conserva el original tras el siguiente `save`: si falla, el error sube
// sin tocar nada.
fn back_up(path: &Path, dir: &Path, name: &str) -> io::Result<()> {
    fs::copy(path, dir.join(format!("{name}.bak")))?;
    Ok(())
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::fs;
    use std::path::Path;

    const CORRUPT: &[u8] = b"{no json";

    /// Deja `name` ilegible y su `.bak` imposible de crear: la copia no puede pisar un directorio.
    pub(crate) fn corrupt_with_blocked_backup(dir: &Path, name: &str) {
        fs::write(dir.join(name), CORRUPT).unwrap();
        let backup = dir.join(format!("{name}.bak"));
        fs::create_dir(&backup).unwrap();
        fs::write(backup.join("resto"), "x").unwrap();
    }

    pub(crate) fn assert_still_corrupt(dir: &Path, name: &str) {
        assert_eq!(fs::read(dir.join(name)).unwrap(), CORRUPT);
    }
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::test_support::{assert_still_corrupt, corrupt_with_blocked_backup};
    use super::*;

    const NAME: &str = "f.json";
    const SCHEMA: u32 = 1;

    #[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
    struct Doc {
        schema: u32,
        value: u32,
    }

    fn load_doc(dir: &Path) -> io::Result<Doc> {
        load(dir, NAME, SCHEMA)
    }

    fn doc(value: u32) -> Doc {
        Doc {
            schema: SCHEMA,
            value,
        }
    }

    fn assert_set_aside(content: &[u8]) {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(NAME), content).unwrap();
        assert_eq!(load_doc(dir.path()).unwrap(), Doc::default());
        assert_eq!(fs::read(dir.path().join("f.json.bak")).unwrap(), content);
    }

    #[test]
    fn ausente_es_default() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load_doc(dir.path()).unwrap(), Doc::default());
        assert!(!dir.path().join("f.json.bak").exists());
    }

    #[test]
    fn corrupto_se_aparta_y_da_default() {
        assert_set_aside(b"{no json");
    }

    #[test]
    fn schema_distinto_se_aparta() {
        assert_set_aside(br#"{"schema":99,"value":7}"#);
    }

    #[test]
    fn bak_fallido_es_error() {
        let dir = tempfile::tempdir().unwrap();
        corrupt_with_blocked_backup(dir.path(), NAME);
        assert!(load_doc(dir.path()).is_err());
        assert_still_corrupt(dir.path(), NAME);
    }

    #[test]
    fn error_de_lectura_no_crea_bak() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join(NAME)).unwrap();
        assert!(load_doc(dir.path()).is_err());
        assert!(!dir.path().join("f.json.bak").exists());
    }

    #[test]
    fn guardado_no_deja_tmp() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("a").join("b");
        save(&dir, NAME, &doc(1)).unwrap();
        save(&dir, NAME, &doc(2)).unwrap();
        assert!(!dir.join("f.json.tmp").exists());
        assert_eq!(load_doc(&dir).unwrap(), doc(2));
    }

    #[test]
    fn guardado_destino_directorio_falla() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join(NAME);
        fs::create_dir(&target).unwrap();
        fs::write(target.join("resto"), "x").unwrap();
        assert!(save(dir.path(), NAME, &doc(1)).is_err());
        assert_eq!(fs::read(target.join("resto")).unwrap(), b"x");
    }
}
