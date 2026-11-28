//! Errores del lector GGUF.

/// El `Display` de `Io` es fijo a propósito: llega a la UI como motivo de una
/// entrada inválida y no debe filtrar rutas ni el detalle del sistema.
#[derive(Debug, thiserror::Error)]
pub enum GgufError {
    #[error("no se pudo leer el fichero")]
    Io(#[from] std::io::Error),
    #[error("el fichero no es un GGUF")]
    NotGguf,
    #[error("versión de GGUF no soportada: {0}")]
    UnsupportedVersion(u32),
    #[error("fichero truncado: en el byte {offset} se necesitan {needed} bytes más")]
    Truncated { offset: u64, needed: u64 },
    #[error("GGUF corrupto: {0}")]
    Corrupt(String),
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mensaje_de_io_es_fijo() {
        let error = GgufError::Io(std::io::Error::other("C:\\secreto"));
        assert!(!error.to_string().contains("secreto"));
    }
}
