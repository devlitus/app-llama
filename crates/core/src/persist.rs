//! Escritura atómica de ficheros de estado compartida por los almacenes JSON.
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

/// Escribe `bytes` en `dir/final_name` pasando por `dir/temp_name`. `sync_all` va antes del
/// `rename` para que un corte de luz no deje un fichero final vacío o a medias.
pub(crate) fn write_atomic(
    dir: &Path,
    temp_name: &str,
    final_name: &str,
    bytes: &[u8],
) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let temp = dir.join(temp_name);
    let mut file = File::create(&temp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temp, dir.join(final_name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escritura_atomica_crea_directorio_y_no_deja_temporal() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("a").join("b");
        write_atomic(&dir, "f.tmp", "f.json", b"uno").unwrap();
        assert_eq!(fs::read(dir.join("f.json")).unwrap(), b"uno");
        assert!(!dir.join("f.tmp").exists());
    }

    #[test]
    fn escritura_atomica_reemplaza() {
        let dir = tempfile::tempdir().unwrap();
        write_atomic(dir.path(), "f.tmp", "f.json", b"uno").unwrap();
        write_atomic(dir.path(), "f.tmp", "f.json", b"dos").unwrap();
        assert_eq!(fs::read(dir.path().join("f.json")).unwrap(), b"dos");
    }

    #[test]
    fn escritura_atomica_falla_si_el_destino_es_directorio() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("f.json");
        fs::create_dir(&target).unwrap();
        fs::write(target.join("resto"), "x").unwrap();
        assert!(write_atomic(dir.path(), "f.tmp", "f.json", b"uno").is_err());
        assert!(target.is_dir());
        assert_eq!(fs::read(target.join("resto")).unwrap(), b"x");
    }
}
