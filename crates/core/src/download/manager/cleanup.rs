//! Borrado de los ficheros de una unidad al cancelarla o quitarla, sin tocar los
//! que otra unidad de la cola sigue necesitando (Diseño §8, #72).
use std::collections::HashSet;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use super::dest_key;
use crate::download::error::DownloadError;
use crate::download::model::{DownloadId, DownloadUnit, FileSpec, FileStatus, UnitState};
use crate::download::paths::{join_without_traversal, part_path};
use crate::download::verify::is_already_renamed;
use crate::hf::RepoId;
use crate::hf::quant::strip_gguf_extension;

/// Destinos (como `dest_key`) que protegen las demás unidades.
#[derive(Debug, Default)]
pub(super) struct ProtectedKeys {
    /// Destinos cuyo `.part` sigue en uso.
    parts: HashSet<String>,
    /// Destinos cuyo final da por suyo otra unidad.
    finals: HashSet<String>,
}

/// Qué protegen las unidades de `units` distintas de `except`. Un `.part` lo
/// protege toda unidad que aún puede ejecutarse (no terminal o `Failed`, el
/// mismo criterio que `AlreadyQueued`). Un final lo protege toda unidad no
/// `Cancelled` que lo tenga `Preexisting` o ya renombrado.
pub(super) fn protected_keys(units: &[DownloadUnit], except: DownloadId) -> ProtectedKeys {
    let mut protected = ProtectedKeys::default();
    for unit in units.iter().filter(|unit| unit.id != except) {
        for file in &unit.files {
            let key = dest_key(&file.dest);
            if unit.state.blocks_destination() {
                protected.parts.insert(key.clone());
            }
            let owns_final = file.status == FileStatus::Preexisting || is_already_renamed(file);
            if unit.state != UnitState::Cancelled && owns_final {
                protected.finals.insert(key);
            }
        }
    }
    protected
}

/// Qué ficheros de la unidad se borran.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Scope {
    /// Los `.part` y los finales de las partes ya renombradas.
    Everything,
    /// Solo los `.part`: el final puede pertenecer ya a otra descarga.
    PartsOnly,
}

/// La carpeta de modelos de la unidad: la guardada al encolarla o, en las
/// guardadas antes de registrarla, la que sale de quitar a `dest` el repo y la
/// ruta relativa. La igualdad estructural de `is_trusted_dest` hace que ambas
/// coincidan si la guardada es coherente.
fn unit_base<'a>(unit: &'a DownloadUnit, file: &'a FileSpec) -> Option<&'a Path> {
    match &unit.models_dir {
        Some(dir) => Some(dir.as_path()),
        None => {
            let depth = 2 + file.relative_path.split('/').count();
            file.dest.ancestors().nth(depth)
        }
    }
}

/// Si `file.dest` es la que `build_files` habría calculado para la unidad
/// (`<base>/<owner>/<name>/<relative_path>` absoluta) y su base es una de las
/// carpetas de modelos conocidas. `downloads.json` es editable, así que ante la
/// duda no se borra nada.
fn is_trusted_dest(unit: &DownloadUnit, file: &FileSpec, allowed: &[PathBuf]) -> bool {
    let Ok(repo) = RepoId::parse(&unit.repo_id) else {
        return false;
    };
    if !file.dest.is_absolute() || strip_gguf_extension(&file.relative_path).is_none() {
        return false;
    }
    let Some(base) = unit_base(unit, file) else {
        return false;
    };
    if !allowed.iter().any(|dir| dir.as_path() == base) {
        return false;
    }
    let repo_dir = repo
        .as_str()
        .split('/')
        .fold(base.to_path_buf(), |dir, segment| dir.join(segment));
    join_without_traversal(&repo_dir, &file.relative_path)
        .is_some_and(|expected| expected == file.dest)
}

/// Rutas que borra la unidad según `scope`, salvo lo protegido y los ficheros
/// con destino no coherente o fuera de `allowed`. Se decide todo antes de borrar
/// nada porque borrar un `.part` cambia el resultado de `is_already_renamed`.
fn doomed_paths(
    unit: &DownloadUnit,
    units: &[DownloadUnit],
    scope: Scope,
    allowed: &[PathBuf],
) -> Vec<PathBuf> {
    let protected = protected_keys(units, unit.id);
    unit.files
        .iter()
        .filter(|file| is_trusted_dest(unit, file, allowed))
        .flat_map(|file| {
            let key = dest_key(&file.dest);
            let part = (!protected.parts.contains(&key)).then(|| part_path(&file.dest));
            let renamed = (scope == Scope::Everything
                && is_already_renamed(file)
                && !protected.finals.contains(&key))
            .then(|| file.dest.clone());
            part.into_iter().chain(renamed)
        })
        .collect()
}

/// Borra `path`. Que no exista o que el sistema rechace su nombre cuenta como
/// borrado: un fichero con un nombre inválido no puede existir, y fallar aquí
/// impediría quitar unidades guardadas antes de las reglas de nombres.
async fn remove_stale(path: &Path) -> Result<(), DownloadError> {
    match tokio::fs::remove_file(path).await {
        Err(error)
            if !matches!(
                error.kind(),
                ErrorKind::NotFound | ErrorKind::InvalidFilename
            ) =>
        {
            Err(error.into())
        }
        _ => Ok(()),
    }
}

/// Borra lo que es de `unit` según `scope` y no protege otra unidad de `units`,
/// siempre que cuelgue de una carpeta de `allowed`.
/// Intenta borrarlo todo aunque algo falle y devuelve el primer error.
pub(super) async fn delete_unit_files(
    unit: &DownloadUnit,
    units: &[DownloadUnit],
    scope: Scope,
    allowed: &[PathBuf],
) -> Result<(), DownloadError> {
    let mut first_error = None;
    for path in doomed_paths(unit, units, scope, allowed) {
        if let Err(error) = remove_stale(&path).await {
            first_error.get_or_insert(error);
        }
    }
    first_error.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;
    use std::fs;
    use std::path::Path;

    use super::*;
    use crate::download::manager::dest_key;
    use crate::download::test_harness::unit_of;
    use crate::download::test_support::file_spec;
    use crate::download::{DownloadId, FailureKind, FileSpec, FileStatus, UnitState};

    const SIZE: usize = 4;

    /// Parte de `dir/name`; `on_disk` crea el final y `part` crea el `.part`.
    fn file(dir: &Path, name: &str, status: FileStatus, on_disk: bool, part: bool) -> FileSpec {
        let dest = dir.join(name);
        if on_disk {
            fs::write(&dest, [1u8; SIZE]).expect("final");
        }
        if part {
            fs::write(crate::download::part_path(&dest), [1u8; SIZE]).expect(".part");
        }
        FileSpec {
            status,
            ..file_spec(String::new(), &dest, SIZE)
        }
    }

    fn keys(dir: &Path, names: &[&str]) -> HashSet<String> {
        names.iter().map(|name| dest_key(&dir.join(name))).collect()
    }

    /// Unidad `Failed` de `repo_id` con un único fichero `relative` en `dest`,
    /// con su `.part` escrito (hay que crear el directorio antes).
    fn failed_unit(repo_id: &str, relative: &str, dest: &Path) -> DownloadUnit {
        fs::create_dir_all(dest.parent().expect("padre")).expect("directorio");
        fs::write(crate::download::part_path(dest), [1u8; SIZE]).expect(".part");
        unwritten_unit(repo_id, relative, dest)
    }

    /// Como `failed_unit`, sin tocar el disco: sirve para nombres que el sistema
    /// no deja crear.
    fn unwritten_unit(repo_id: &str, relative: &str, dest: &Path) -> DownloadUnit {
        let spec = FileSpec {
            relative_path: relative.to_string(),
            ..file_spec(String::new(), dest, SIZE)
        };
        let mut unit = unit_of(1, UnitState::Failed(FailureKind::Network), vec![spec]);
        unit.repo_id = repo_id.to_string();
        unit
    }

    fn doomed(unit: &DownloadUnit, allowed: &[PathBuf]) -> Vec<PathBuf> {
        doomed_paths(unit, std::slice::from_ref(unit), Scope::Everything, allowed)
    }

    /// `base/org/model` más cada segmento de `relative`.
    fn dest_in(base: &Path, relative: &str) -> PathBuf {
        relative
            .split('/')
            .fold(base.join("org").join("model"), |path, segment| {
                path.join(segment)
            })
    }

    /// Unidad de `org/model` con un solo fichero `m.gguf` en `dest_base`, que
    /// guardó `saved_base` como su carpeta de modelos.
    fn unit_based(saved_base: Option<&Path>, dest_base: &Path, relative: &str) -> DownloadUnit {
        let mut unit = unwritten_unit("org/model", relative, &dest_in(dest_base, relative));
        unit.models_dir = saved_base.map(Path::to_path_buf);
        unit
    }

    /// Lo que borra una unidad con base guardada `saved` y `dest` bajo `dest_base`.
    fn doomed_based(
        saved: Option<&Path>,
        dest_base: &Path,
        relative: &str,
        allowed: &[&Path],
    ) -> Vec<PathBuf> {
        let allowed: Vec<PathBuf> = allowed.iter().map(|dir| dir.to_path_buf()).collect();
        doomed(&unit_based(saved, dest_base, relative), &allowed)
    }

    fn part_of(base: &Path, relative: &str) -> PathBuf {
        crate::download::part_path(&dest_in(base, relative))
    }

    #[test]
    fn base_guardada_vigente_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let a = dir.path().join("A");
        let doomed = doomed_based(Some(&a), &a, "Q4/m.gguf", &[&a]);
        assert_eq!(doomed, [part_of(&a, "Q4/m.gguf")]);
    }

    #[test]
    fn base_guardada_anterior_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let (a, b) = (dir.path().join("A"), dir.path().join("B"));
        let doomed = doomed_based(Some(&a), &a, "Q4/m.gguf", &[&b, &a]);
        assert_eq!(doomed, [part_of(&a, "Q4/m.gguf")]);
    }

    #[test]
    fn base_guardada_no_permitida_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let (a, b) = (dir.path().join("A"), dir.path().join("B"));
        assert!(doomed_based(Some(&a), &a, "m.gguf", &[&b]).is_empty());
    }

    #[test]
    fn base_guardada_distinta_del_destino_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let (a, b) = (dir.path().join("A"), dir.path().join("B"));
        assert!(doomed_based(Some(&a), &b, "m.gguf", &[&a, &b]).is_empty());
    }

    #[test]
    fn unidad_sin_base_dentro_de_las_permitidas_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let a = dir.path().join("A");
        let doomed = doomed_based(None, &a, "Q4/m.gguf", &[&a]);
        assert_eq!(doomed, [part_of(&a, "Q4/m.gguf")]);
    }

    #[test]
    fn unidad_sin_base_fuera_de_las_permitidas_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let (a, b) = (dir.path().join("A"), dir.path().join("B"));
        assert!(doomed_based(None, &a, "m.gguf", &[&b]).is_empty());
    }

    #[test]
    fn sin_carpetas_permitidas_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let a = dir.path().join("A");
        assert!(doomed_based(Some(&a), &a, "m.gguf", &[]).is_empty());
    }

    #[test]
    fn base_con_otras_mayusculas_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let saved = dir.path().join("Modelos");
        let allowed = dir.path().join("modelos");
        assert!(doomed_based(Some(&saved), &saved, "m.gguf", &[&allowed]).is_empty());
    }

    #[test]
    fn base_con_separador_final_equivale() {
        let dir = tempfile::tempdir().expect("tmp");
        let a = dir.path().join("A");
        let with_separator = a.join("");
        let doomed = doomed_based(Some(&a), &a, "m.gguf", &[&with_separator]);
        assert_eq!(doomed, [part_of(&a, "m.gguf")]);
    }

    #[cfg(windows)]
    #[test]
    fn base_verbatim_no_equivale() {
        let dir = tempfile::tempdir().expect("tmp");
        let a = dir.path().join("A");
        let mut verbatim = std::ffi::OsString::from(r"\\?\");
        verbatim.push(&a);
        let verbatim = PathBuf::from(verbatim);
        assert!(doomed_based(Some(&verbatim), &verbatim, "m.gguf", &[&a]).is_empty());
    }

    #[test]
    fn destino_coherente_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir
            .path()
            .join("org")
            .join("model")
            .join("Q4")
            .join("m.gguf");
        let unit = failed_unit("org/model", "Q4/m.gguf", &dest);

        assert_eq!(
            doomed(&unit, &[dir.path().to_path_buf()]),
            [crate::download::part_path(&dest)]
        );
    }

    #[test]
    fn nombre_que_d1_rechaza_en_la_base_se_borra() {
        for relative in ["Q4/a?b.gguf", "CON.gguf"] {
            let dir = tempfile::tempdir().expect("tmp");
            let dest = relative
                .split('/')
                .fold(dir.path().join("org").join("model"), |p, c| p.join(c));
            let unit = unwritten_unit("org/model", relative, &dest);

            assert_eq!(
                doomed(&unit, &[dir.path().to_path_buf()]),
                [crate::download::part_path(&dest)],
                "{relative}"
            );
        }
    }

    #[test]
    fn recorrido_en_la_base_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir
            .path()
            .join("org")
            .join("model")
            .join("Q4")
            .join("..")
            .join("m.gguf");
        let unit = failed_unit("org/model", "Q4/../m.gguf", &dest);

        assert!(doomed(&unit, &[dir.path().to_path_buf()]).is_empty());
    }

    #[tokio::test]
    async fn borrado_de_nombre_no_admitido_es_ok() {
        let dir = tempfile::tempdir().expect("tmp");
        let name = format!("{}.gguf.part", "a".repeat(300));

        assert!(remove_stale(&dir.path().join(name)).await.is_ok());
    }

    #[tokio::test]
    async fn borrado_de_directorio_no_vacio_es_error() {
        let dir = tempfile::tempdir().expect("tmp");
        let stale = dir.path().join("x.part");
        fs::create_dir(&stale).expect("directorio");
        fs::write(stale.join("f"), [1u8]).expect("fichero");

        assert!(matches!(
            remove_stale(&stale).await,
            Err(DownloadError::Io(_))
        ));
        assert!(stale.join("f").exists());
    }

    #[test]
    fn destino_en_otra_carpeta_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir.path().join("otra").join("Q4").join("m.gguf");
        let unit = failed_unit("org/model", "Q4/m.gguf", &dest);

        assert!(doomed(&unit, &[dir.path().to_path_buf()]).is_empty());
    }

    #[test]
    fn destino_relativo_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir.path().join("org").join("model").join("m.gguf");
        let mut unit = failed_unit("org/model", "m.gguf", &dest);
        unit.files[0].dest = Path::new("org").join("model").join("m.gguf");

        assert!(doomed(&unit, &[dir.path().to_path_buf()]).is_empty());
    }

    #[test]
    fn relativa_insegura_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir
            .path()
            .join("org")
            .join("model")
            .join("..")
            .join("m.gguf");
        let unit = failed_unit("org/model", "../m.gguf", &dest);

        assert!(doomed(&unit, &[dir.path().to_path_buf()]).is_empty());
    }

    #[test]
    fn relativa_no_gguf_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir.path().join("org").join("model").join("notas.txt");
        let unit = failed_unit("org/model", "notas.txt", &dest);

        assert!(doomed(&unit, &[dir.path().to_path_buf()]).is_empty());
    }

    #[test]
    fn repo_invalido_no_se_borra() {
        let dir = tempfile::tempdir().expect("tmp");
        let dest = dir.path().join("org").join("..").join("m.gguf");
        let unit = failed_unit("org/..", "m.gguf", &dest);

        assert!(doomed(&unit, &[dir.path().to_path_buf()]).is_empty());
    }

    #[test]
    fn protected_keys_segun_estado() {
        let dir = tempfile::tempdir().expect("tmp");
        let at = dir.path();
        let pending = |name: &str| file(at, name, FileStatus::Pending, false, false);
        let renamed = |name: &str| file(at, name, FileStatus::Verified, true, false);
        let units = vec![
            unit_of(1, UnitState::Paused, vec![pending("i")]),
            unit_of(2, UnitState::Queued, vec![pending("a")]),
            unit_of(3, UnitState::Paused, vec![pending("b")]),
            unit_of(
                4,
                UnitState::Failed(FailureKind::Network),
                vec![pending("c"), renamed("j")],
            ),
            unit_of(5, UnitState::Completed, vec![renamed("d")]),
            unit_of(
                6,
                UnitState::Completed,
                vec![file(at, "e", FileStatus::Verified, false, false)],
            ),
            unit_of(
                7,
                UnitState::Cancelled,
                vec![
                    file(at, "f", FileStatus::Verified, true, false),
                    file(at, "g", FileStatus::Preexisting, true, false),
                ],
            ),
            unit_of(
                8,
                UnitState::Completed,
                vec![file(at, "h", FileStatus::Preexisting, true, false)],
            ),
        ];

        let protected = protected_keys(&units, DownloadId(1));

        assert_eq!(protected.parts, keys(at, &["a", "b", "c", "j"]));
        assert_eq!(protected.finals, keys(at, &["d", "h", "j"]));
    }
}
