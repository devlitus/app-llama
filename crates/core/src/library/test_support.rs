//! Utilidades de test para enlaces simbólicos a ficheros.
use std::fs;
use std::path::{Path, PathBuf};

#[cfg(unix)]
fn symlink_file(target: &Path, link: &Path) -> std::io::Result<()> {
    std::os::unix::fs::symlink(target, link)
}

/// En Windows crear un enlace simbólico exige el modo desarrollador o privilegios.
#[cfg(windows)]
fn symlink_file(target: &Path, link: &Path) -> std::io::Result<()> {
    std::os::windows::fs::symlink_file(target, link)
}

/// Enlace simbólico a un fichero; `false` (con aviso) si el sistema no lo permite.
/// En CI el fallo no se omite: un test saltado en silencio parecería verde.
pub fn link_file(target: &Path, link: &Path) -> bool {
    link_or_skip(symlink_file(target, link), std::env::var_os("CI").is_some())
}

fn link_or_skip(result: std::io::Result<()>, in_ci: bool) -> bool {
    match result {
        Ok(()) => true,
        Err(error) if in_ci => panic!("no se pueden crear enlaces simbólicos ({error})"),
        Err(error) => {
            eprintln!("test omitido: no se pueden crear enlaces simbólicos ({error})");
            false
        }
    }
}

/// Como la caché de Hugging Face: `snapshot/<name>` apunta a `blobs/<hash>`.
/// Devuelve los enlaces, o `None` si no se pueden crear.
pub fn link_blobs(base: &Path, names: &[&str], bytes: &[u8]) -> Option<Vec<PathBuf>> {
    let blobs = base.join("blobs");
    let snapshot = base.join("snapshot");
    fs::create_dir_all(&blobs).unwrap();
    fs::create_dir_all(&snapshot).unwrap();
    let mut links = Vec::new();
    for (index, name) in names.iter().enumerate() {
        let blob = blobs.join(format!("sha256-{index:04}"));
        fs::write(&blob, bytes).unwrap();
        let link = snapshot.join(name);
        if !link_file(&blob, &link) {
            return None;
        }
        links.push(link);
    }
    Some(links)
}

#[cfg(test)]
mod tests {
    use std::io;

    use super::*;

    #[test]
    fn fallo_de_enlace_fuera_de_ci_se_omite() {
        assert!(!link_or_skip(Err(io::Error::other("1314")), false));
    }

    #[test]
    #[should_panic(expected = "1314")]
    fn fallo_de_enlace_en_ci_hace_panic() {
        link_or_skip(Err(io::Error::other("1314")), true);
    }

    #[test]
    fn enlace_creado() {
        assert!(link_or_skip(Ok(()), true));
    }
}
