//! Persistencia JSON con el patrón del proyecto (ver `runtime/state.rs` y `download/store.rs`).
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

use serde::Serialize;
use serde::de::DeserializeOwned;

/// Un fichero ausente equivale a `T::default()`. Uno ilegible (no UTF-8, no parseable o de otro
/// `schema`) también, pero se conserva como `<name>.bak`. Cualquier otro fallo de lectura se
/// devuelve sin tocar nada: tratarlo como valor por defecto dejaría que un `save` posterior
/// destruya el fichero.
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
            back_up(&path, dir, name);
            Ok(T::default())
        }
    }
}

/// Escribe a `<name>.tmp` y renombra: el fichero final nunca queda a medias.
pub fn save<T: Serialize>(dir: &Path, name: &str, value: &T) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(value).map_err(io::Error::from)?;
    let temp = dir.join(format!("{name}.tmp"));
    fs::write(&temp, json)?;
    fs::rename(&temp, dir.join(name))
}

fn parse_with_schema<T: DeserializeOwned>(bytes: &[u8], schema: u32) -> Option<T> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    if value.get("schema")?.as_u64()? != u64::from(schema) {
        return None;
    }
    serde_json::from_value(value).ok()
}

// La copia es un auxilio de diagnóstico: si falla, arrancar limpio sigue siendo lo correcto.
fn back_up(path: &Path, dir: &Path, name: &str) {
    let _ = fs::copy(path, dir.join(format!("{name}.bak")));
}
