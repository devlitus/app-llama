//! Errores de la biblioteca. Los mensajes no llevan rutas ni el detalle del SO
//! porque llegan a la UI; el único nombre que citan es el de un fichero.
use thiserror::Error;

use crate::config::SettingsError;
use crate::gguf::GgufError;

#[derive(Debug, Error)]
pub enum LibraryError {
    #[error("el modelo no está en la biblioteca")]
    UnknownModel,
    #[error("el fichero está fuera del directorio de modelos")]
    OutsideModelsDir,
    #[error("no se pudieron borrar {remaining} fichero(s) del modelo")]
    PartialDelete { remaining: usize },
    #[error("el fichero no existe")]
    MissingFile,
    #[error("el fichero no es un .gguf")]
    NotGgufFile,
    #[error("ya existe un fichero llamado {0}")]
    AlreadyExists(String),
    #[error("el modelo ya está en el directorio de modelos")]
    AlreadyInLibrary,
    #[error("{}", missing_shards_message(.0))]
    MissingShards(Vec<u32>),
    #[error("no hay espacio suficiente en el disco")]
    InsufficientSpace { needed: u64, available: u64 },
    #[error("ya hay una importación en curso")]
    ImportInProgress,
    #[error("el fichero no es un GGUF válido: {0}")]
    InvalidGguf(#[from] GgufError),
    #[error(transparent)]
    Settings(#[from] SettingsError),
    #[error("error de acceso al disco")]
    Io(#[from] std::io::Error),
}

fn missing_shards_message(missing: &[u32]) -> String {
    if let [only] = missing {
        return format!("falta el shard {only}");
    }
    let list: Vec<String> = missing.iter().map(u32::to_string).collect();
    format!("faltan los shards {}", list.join(", "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mensaje_de_un_shard_que_falta() {
        let message = LibraryError::MissingShards(vec![2]).to_string();
        assert_eq!(message, "falta el shard 2");
    }

    #[test]
    fn mensaje_de_varios_shards_que_faltan() {
        let message = LibraryError::MissingShards(vec![2, 3]).to_string();
        assert_eq!(message, "faltan los shards 2, 3");
    }

    #[test]
    fn mensajes_de_error_sin_rutas() {
        let already_exists = LibraryError::AlreadyExists("m.gguf".to_string()).to_string();
        assert!(already_exists.contains("m.gguf"));
        let io = LibraryError::Io(std::io::Error::other("C:\\secreto")).to_string();
        assert!(!io.contains("secreto"));
        assert!(!already_exists.contains("secreto"));
    }
}
