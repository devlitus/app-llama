//! Modelo de la biblioteca tal como lo ve la UI.
use std::path::PathBuf;

use serde::Serialize;

use crate::gguf::GgufSummary;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Origin {
    /// Dentro del directorio de modelos.
    Local,
    /// Importado por referencia: el fichero vive donde lo puso el usuario.
    Referenced,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub enum ModelStatus {
    Ready,
    /// Faltan shards (índices desde 1).
    Incomplete {
        missing: Vec<u32>,
    },
    Invalid {
        reason: String,
    },
    /// Una referencia cuyo fichero ya no está.
    Missing,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LibraryEntry {
    /// Ruta absoluta del primer shard (o del único fichero) como texto.
    pub id: String,
    pub display_name: String,
    pub origin: Origin,
    pub files: Vec<PathBuf>,
    pub total_bytes: u64,
    pub shards: usize,
    /// Con `parameter_count` sumado en todos los shards.
    pub summary: Option<GgufSummary>,
    pub status: ModelStatus,
}
