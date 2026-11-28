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
pub fn link_file(target: &Path, link: &Path) -> bool {
    match symlink_file(target, link) {
        Ok(()) => true,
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
