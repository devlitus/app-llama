//! Repositorio de Hugging Face del que salió un modelo descargado.
use std::path::{Component, Path};

use super::entry::{LibraryEntry, Origin};
use crate::hf::RepoId;

const MIN_COMPONENTS: usize = 3;

/// Las descargas se guardan en `models_dir/<owner>/<repo>/…`, así que el repo
/// se deduce de la ruta. Las referencias no tienen esa estructura.
pub fn origin_repo(entry: &LibraryEntry, models_dir: &Path) -> Option<RepoId> {
    if entry.origin != Origin::Local {
        return None;
    }
    let relative = Path::new(&entry.id).strip_prefix(models_dir).ok()?;
    let names: Vec<&str> = relative
        .components()
        .map(|component| match component {
            Component::Normal(name) => name.to_str(),
            _ => None,
        })
        .collect::<Option<_>>()?;
    if names.len() < MIN_COMPONENTS {
        return None;
    }
    RepoId::parse(&format!("{}/{}", names[0], names[1])).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::ModelStatus;

    fn models_dir() -> std::path::PathBuf {
        Path::new("models").to_path_buf()
    }

    fn entry(origin: Origin, relative: &str) -> LibraryEntry {
        let path = models_dir().join(relative);
        LibraryEntry {
            id: path.to_string_lossy().into_owned(),
            display_name: "m".to_owned(),
            origin,
            files: vec![path],
            total_bytes: 0,
            shards: 1,
            summary: None,
            status: ModelStatus::Ready,
        }
    }

    fn repo_of(origin: Origin, relative: &str) -> Option<String> {
        origin_repo(&entry(origin, relative), &models_dir()).map(|repo| repo.as_str().to_owned())
    }

    #[test]
    fn repo_de_descarga_normal() {
        assert_eq!(
            repo_of(Origin::Local, "Qwen/Qwen3-8B-GGUF/m.gguf").as_deref(),
            Some("Qwen/Qwen3-8B-GGUF")
        );
    }

    #[test]
    fn repo_con_subcarpeta_de_cuantizacion() {
        assert_eq!(
            repo_of(Origin::Local, "o/r/Q4_K_M/m-00001-of-00002.gguf").as_deref(),
            Some("o/r")
        );
    }

    #[test]
    fn sin_repo_si_fichero_en_la_raiz() {
        assert_eq!(repo_of(Origin::Local, "m.gguf"), None);
    }

    #[test]
    fn sin_repo_con_un_solo_nivel() {
        assert_eq!(repo_of(Origin::Local, "o/m.gguf"), None);
    }

    #[test]
    fn sin_repo_si_es_referencia() {
        assert_eq!(repo_of(Origin::Referenced, "o/r/m.gguf"), None);
    }

    #[test]
    fn sin_repo_fuera_de_models_dir() {
        let mut outside = entry(Origin::Local, "m.gguf");
        outside.id = Path::new("otra")
            .join("o/r/m.gguf")
            .to_string_lossy()
            .into_owned();
        assert_eq!(origin_repo(&outside, &models_dir()), None);
    }

    #[test]
    fn sin_repo_si_repoid_invalido() {
        assert_eq!(repo_of(Origin::Local, "o/r..x/m.gguf"), None);
        assert_eq!(repo_of(Origin::Local, "o/rñ/m.gguf"), None);
    }
}
