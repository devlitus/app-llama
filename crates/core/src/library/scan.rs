//! Escaneo del directorio de modelos y de las referencias del índice.
use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::entry::{LibraryEntry, ModelStatus, Origin};
use super::group::{FileGroup, group_files, group_of};
use super::index::LibraryIndex;
use crate::download::display_name;
use crate::gguf::{GgufError, GgufSummary, read_summary};
use crate::hf::quant::strip_gguf_extension;

/// Niveles de carpeta bajo `models_dir`: `<owner>/<name>/` de las descargas más
/// hasta tres subcarpetas de la ruta de Hugging Face.
const MAX_DEPTH: u32 = 5;

/// Ficheros `.gguf` de `models_dir`, sin seguir enlaces simbólicos ni *junctions*.
pub fn list_gguf_files(models_dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    collect_gguf_files(models_dir, MAX_DEPTH, Links::Skip, &mut files);
    files
}

/// Qué hacer con los enlaces simbólicos al recorrer una carpeta.
#[derive(Clone, Copy)]
enum Links {
    /// Dentro de `models_dir`: un enlace podría sacar el recorrido (y el borrado) de ahí.
    Skip,
    /// Fuera de `models_dir`: la caché de Hugging Face guarda cada `.gguf` como enlace a un blob.
    Follow,
}

impl Links {
    fn metadata(self, path: &Path) -> io::Result<fs::Metadata> {
        match self {
            Links::Skip => fs::symlink_metadata(path),
            Links::Follow => fs::metadata(path),
        }
    }
}

/// `levels_left` es cuántas carpetas más se pueden bajar desde `dir`.
fn collect_gguf_files(dir: &Path, levels_left: u32, links: Links, files: &mut Vec<PathBuf>) {
    let Ok(children) = fs::read_dir(dir) else {
        return;
    };
    for child in children.flatten() {
        let path = child.path();
        let Ok(metadata) = links.metadata(&path) else {
            continue;
        };
        if metadata.is_file() {
            if is_listable_gguf(&path) {
                files.push(path);
            }
        } else if metadata.is_dir() && levels_left > 0 {
            collect_gguf_files(&path, levels_left - 1, links, files);
        }
    }
}

/// Un `id` es la ruta como texto, así que una ruta que no es UTF-8 no cuenta.
fn is_listable_gguf(path: &Path) -> bool {
    path.to_str().is_some()
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| strip_gguf_extension(name).is_some())
}

pub fn scan(models_dir: &Path, index: &LibraryIndex) -> Vec<LibraryEntry> {
    let local_files = list_gguf_files(models_dir);
    let mut entries: Vec<LibraryEntry> = group_files(&local_files)
        .into_iter()
        .filter_map(|group| build_entry(group, Origin::Local))
        .collect();
    let local_paths = canonical_paths(entries.iter().flat_map(|entry| &entry.files));
    let mut seen: HashSet<String> = entries.iter().map(|entry| entry.id.clone()).collect();
    // Una referencia que ya sale como `Local` se descarta: gana la local.
    for entry in referenced_entries(index) {
        let is_local = entry
            .files
            .first()
            .is_some_and(|first| resolves_to_any(first, &local_paths));
        if !is_local && seen.insert(entry.id.clone()) {
            entries.push(entry);
        }
    }
    entries.sort_by_cached_key(|entry| (entry.display_name.to_lowercase(), entry.id.clone()));
    entries
}

/// La ruta canónica identifica un fichero aunque se escriba con `..` u otras mayúsculas.
pub(super) fn canonical_paths<'a>(
    files: impl IntoIterator<Item = &'a PathBuf>,
) -> HashSet<PathBuf> {
    files
        .into_iter()
        .filter_map(|file| fs::canonicalize(file).ok())
        .collect()
}

pub(super) fn resolves_to_any(file: &Path, canonical_paths: &HashSet<PathBuf>) -> bool {
    fs::canonicalize(file).is_ok_and(|path| canonical_paths.contains(&path))
}

fn referenced_entries(index: &LibraryIndex) -> Vec<LibraryEntry> {
    index
        .references
        .iter()
        .filter_map(|reference| {
            if fs::metadata(reference).is_ok_and(|metadata| metadata.is_file()) {
                build_entry(group_with_siblings(reference), Origin::Referenced)
            } else {
                missing_entry(reference)
            }
        })
        .collect()
}

/// El índice guarda solo el primer shard: el resto se busca en su carpeta, que está
/// fuera de `models_dir` y puede ser una carpeta de enlaces.
pub(super) fn group_with_siblings(reference: &Path) -> FileGroup {
    let mut candidates = Vec::new();
    if let Some(dir) = reference.parent() {
        collect_gguf_files(dir, 0, Links::Follow, &mut candidates);
    }
    group_of(reference, &candidates)
}

fn missing_entry(reference: &Path) -> Option<LibraryEntry> {
    let (id, display_name) = id_and_display_name(reference)?;
    Some(LibraryEntry {
        id,
        display_name,
        origin: Origin::Referenced,
        files: vec![reference.to_path_buf()],
        total_bytes: 0,
        shards: 1,
        summary: None,
        status: ModelStatus::Missing,
    })
}

fn id_and_display_name(first: &Path) -> Option<(String, String)> {
    let file_name = first.file_name()?.to_str()?;
    Some((first.to_str()?.to_owned(), display_name(file_name)))
}

fn build_entry(group: FileGroup, origin: Origin) -> Option<LibraryEntry> {
    let (first, rest) = group.files.split_first()?;
    let (id, display_name) = id_and_display_name(first)?;
    let (summary, status) = match summarize(first, rest, &group.missing) {
        Err(reason) => (None, ModelStatus::Invalid { reason }),
        Ok(summary) if group.missing.is_empty() => (Some(summary), ModelStatus::Ready),
        Ok(summary) => (
            Some(summary),
            ModelStatus::Incomplete {
                missing: group.missing,
            },
        ),
    };
    Some(LibraryEntry {
        id,
        display_name,
        origin,
        total_bytes: total_bytes(&group.files),
        shards: group.files.len(),
        files: group.files,
        summary,
        status,
    })
}

/// Resumen del primer fichero presente con los parámetros de todos los shards sumados.
/// El error es el motivo que verá el usuario: cita cualquier shard que no sea el 1.
fn summarize(first: &Path, rest: &[PathBuf], missing: &[u32]) -> Result<GgufSummary, String> {
    let mut summary = read_summary(first).map_err(|error| {
        if missing.contains(&1) {
            shard_reason(first, &error)
        } else {
            error.to_string()
        }
    })?;
    for shard in rest {
        let parameters = read_summary(shard)
            .map_err(|error| shard_reason(shard, &error))?
            .parameter_count;
        summary.parameter_count = summary.parameter_count.saturating_add(parameters);
    }
    Ok(summary)
}

fn shard_reason(shard: &Path, error: &GgufError) -> String {
    let name = shard.file_name().unwrap_or_default().to_string_lossy();
    format!("{name}: {error}")
}

fn total_bytes(files: &[PathBuf]) -> u64 {
    files
        .iter()
        .filter_map(|file| fs::metadata(file).ok())
        .map(|metadata| metadata.len())
        .sum()
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::gguf::test_support::{GgufBuilder, TestValue};
    use crate::library::test_support::{link_blobs, link_file};

    const TENSOR_BYTES: usize = 16;

    /// GGUF válido con `tensors` tensores F32 de 4 parámetros cada uno.
    fn valid_model(tensors: usize) -> Vec<u8> {
        model_builder(tensors).build()
    }

    fn model_builder(tensors: usize) -> GgufBuilder {
        let builder =
            GgufBuilder::v3().kv("general.architecture", TestValue::Str("llama".to_string()));
        (0..tensors)
            .fold(builder, |builder, i| {
                builder.tensor_with(&format!("t{i}"), &[4], 0, (i * TENSOR_BYTES) as u64)
            })
            .tensor_data(tensors * TENSOR_BYTES)
    }

    fn truncated(mut bytes: Vec<u8>) -> Vec<u8> {
        bytes.pop();
        bytes
    }

    fn write(dir: &Path, relative: &str, bytes: &[u8]) -> PathBuf {
        let path = relative
            .split('/')
            .fold(dir.to_path_buf(), |path, part| path.join(part));
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, bytes).unwrap();
        path
    }

    fn scan_dir(models_dir: &Path) -> Vec<LibraryEntry> {
        scan(models_dir, &LibraryIndex::default())
    }

    fn names(entries: &[LibraryEntry]) -> Vec<&str> {
        entries
            .iter()
            .map(|entry| entry.display_name.as_str())
            .collect()
    }

    fn index_with(references: Vec<PathBuf>) -> LibraryIndex {
        LibraryIndex {
            references,
            ..LibraryIndex::default()
        }
    }

    #[test]
    fn directorio_inexistente_da_lista_vacia() {
        let base = tempfile::tempdir().unwrap();
        let missing = base.path().join("no-existe");
        assert_eq!(list_gguf_files(&missing), Vec::<PathBuf>::new());
        assert!(scan_dir(&missing).is_empty());
    }

    #[test]
    fn ignora_no_gguf_y_temporales() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "a.gguf", &valid_model(1));
        write(base.path(), "b.gguf.part", &valid_model(1));
        write(base.path(), "c.txt", b"texto");
        write(base.path(), "d.gguf.importing", &valid_model(1));
        let entries = scan_dir(base.path());
        assert_eq!(names(&entries), vec!["a"]);
        assert_eq!(entries[0].status, ModelStatus::Ready);
    }

    #[test]
    fn extension_en_mayusculas_cuenta() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "A.GGUF", &valid_model(1));
        assert_eq!(names(&scan_dir(base.path())), vec!["A"]);
    }

    #[test]
    fn escanea_subdirectorios_hasta_cinco_niveles() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "n0.gguf", &valid_model(1));
        write(base.path(), "org/repo/n2.gguf", &valid_model(1));
        write(base.path(), "a/b/c/d/e/n5.gguf", &valid_model(1));
        write(base.path(), "a/b/c/d/e/f/n6.gguf", &valid_model(1));
        assert_eq!(names(&scan_dir(base.path())), vec!["n0", "n2", "n5"]);
    }

    #[test]
    fn escanear_aisla_ficheros_invalidos() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "bueno.gguf", &valid_model(1));
        write(base.path(), "cortado.gguf", &truncated(valid_model(1)));
        let garbage: Vec<u8> = (0..64).map(|i| (i * 37 + 11) as u8).collect();
        write(base.path(), "basura.gguf", &garbage);
        let entries = scan_dir(base.path());
        assert_eq!(names(&entries), vec!["basura", "bueno", "cortado"]);
        assert!(
            matches!(&entries[0].status, ModelStatus::Invalid { reason } if !reason.is_empty())
        );
        assert_eq!(entries[1].status, ModelStatus::Ready);
        assert!(
            matches!(&entries[2].status, ModelStatus::Invalid { reason } if !reason.is_empty())
        );
        assert!(entries[0].summary.is_none());
    }

    #[test]
    fn split_completo_es_una_entrada() {
        let base = tempfile::tempdir().unwrap();
        let files = [
            write(base.path(), "m-00001-of-00003.gguf", &valid_model(2)),
            write(base.path(), "m-00002-of-00003.gguf", &valid_model(3)),
            write(base.path(), "m-00003-of-00003.gguf", &valid_model(1)),
        ];
        let entries = scan_dir(base.path());
        assert_eq!(entries.len(), 1);
        let entry = &entries[0];
        assert_eq!(entry.shards, 3);
        assert_eq!(entry.files, files);
        assert_eq!(entry.id, files[0].to_str().unwrap());
        assert_eq!(entry.origin, Origin::Local);
        assert_eq!(entry.status, ModelStatus::Ready);
        let expected_bytes: u64 = files
            .iter()
            .map(|file| fs::metadata(file).unwrap().len())
            .sum();
        assert_eq!(entry.total_bytes, expected_bytes);
        assert_eq!(entry.summary.as_ref().unwrap().parameter_count, 24);
    }

    #[test]
    fn split_incompleto() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "m-00001-of-00003.gguf", &valid_model(1));
        write(base.path(), "m-00003-of-00003.gguf", &valid_model(1));
        let entries = scan_dir(base.path());
        assert_eq!(entries.len(), 1);
        assert_eq!(
            entries[0].status,
            ModelStatus::Incomplete { missing: vec![2] }
        );
        assert_eq!(entries[0].shards, 2);
    }

    #[test]
    fn shard_intermedio_corrupto_invalida_el_grupo() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "m-00001-of-00003.gguf", &valid_model(1));
        write(
            base.path(),
            "m-00002-of-00003.gguf",
            &truncated(valid_model(1)),
        );
        write(base.path(), "m-00003-of-00003.gguf", &valid_model(1));
        let entries = scan_dir(base.path());
        assert_eq!(entries.len(), 1);
        assert!(matches!(
            &entries[0].status,
            ModelStatus::Invalid { reason } if reason.contains("m-00002-of-00003.gguf")
        ));
    }

    #[test]
    fn primer_shard_corrupto_no_cita_el_nombre() {
        let base = tempfile::tempdir().unwrap();
        write(
            base.path(),
            "m-00001-of-00002.gguf",
            &truncated(valid_model(1)),
        );
        write(base.path(), "m-00002-of-00002.gguf", &valid_model(1));
        let entries = scan_dir(base.path());
        assert!(matches!(
            &entries[0].status,
            ModelStatus::Invalid { reason } if !reason.contains("m-0000")
        ));
    }

    #[test]
    fn split_sin_primer_shard_resume_el_primero_presente() {
        let base = tempfile::tempdir().unwrap();
        let second = model_builder(2).kv("general.name", TestValue::Str("Segundo".to_string()));
        write(base.path(), "m-00002-of-00003.gguf", &second.build());
        write(base.path(), "m-00003-of-00003.gguf", &valid_model(1));
        let entries = scan_dir(base.path());
        assert_eq!(entries.len(), 1);
        assert_eq!(
            entries[0].status,
            ModelStatus::Incomplete { missing: vec![1] }
        );
        assert_eq!(entries[0].shards, 2);
        let summary = entries[0].summary.as_ref().unwrap();
        assert_eq!(summary.name.as_deref(), Some("Segundo"));
        assert_eq!(summary.parameter_count, 12);
    }

    #[test]
    fn split_sin_primer_shard_corrupto_cita_el_nombre() {
        let base = tempfile::tempdir().unwrap();
        write(
            base.path(),
            "m-00002-of-00003.gguf",
            &truncated(valid_model(1)),
        );
        write(base.path(), "m-00003-of-00003.gguf", &valid_model(1));
        let entries = scan_dir(base.path());
        assert_eq!(entries.len(), 1);
        assert!(matches!(
            &entries[0].status,
            ModelStatus::Invalid { reason } if reason.contains("m-00002-of-00003.gguf")
        ));
    }

    #[test]
    fn nombre_visible_es_el_del_fichero() {
        let base = tempfile::tempdir().unwrap();
        let first = model_builder(1).kv("general.name", TestValue::Str("Llama".to_string()));
        write(
            base.path(),
            "llama-7b.Q4_K_M-00001-of-00002.gguf",
            &first.build(),
        );
        write(
            base.path(),
            "llama-7b.Q4_K_M-00002-of-00002.gguf",
            &valid_model(1),
        );
        let entries = scan_dir(base.path());
        assert_eq!(entries[0].display_name, "llama-7b.Q4_K_M");
        assert_eq!(
            entries[0].summary.as_ref().unwrap().name.as_deref(),
            Some("Llama")
        );
    }

    #[test]
    fn referencia_existente() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let outside = write(&base.path().join("fuera"), "r.gguf", &valid_model(1));
        let entries = scan(&models, &index_with(vec![outside.clone()]));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Referenced);
        assert_eq!(entries[0].status, ModelStatus::Ready);
        assert_eq!(entries[0].id, outside.to_str().unwrap());
    }

    #[test]
    fn referencia_de_split_se_agrupa_con_sus_hermanos() {
        let base = tempfile::tempdir().unwrap();
        let first = write(
            &base.path().join("fuera"),
            "m-00001-of-00002.gguf",
            &valid_model(1),
        );
        write(
            &base.path().join("fuera"),
            "m-00002-of-00002.gguf",
            &valid_model(1),
        );
        let entries = scan(&base.path().join("models"), &index_with(vec![first]));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].shards, 2);
        assert_eq!(entries[0].status, ModelStatus::Ready);
    }

    #[test]
    fn referencia_desaparecida() {
        let base = tempfile::tempdir().unwrap();
        let gone = base.path().join("fuera").join("fantasma.gguf");
        let entries = scan(&base.path().join("models"), &index_with(vec![gone.clone()]));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Referenced);
        assert_eq!(entries[0].status, ModelStatus::Missing);
        assert_eq!(entries[0].display_name, "fantasma");
        assert_eq!(entries[0].files, vec![gone]);
    }

    #[test]
    fn referencia_dentro_de_models_dir_sale_como_local() {
        let base = tempfile::tempdir().unwrap();
        let inside = write(base.path(), "m.gguf", &valid_model(1));
        let entries = scan(base.path(), &index_with(vec![inside]));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Local);
    }

    #[test]
    fn referencia_escrita_con_dotdot_sale_como_local() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let local = write(&models, "m.gguf", &valid_model(1));
        fs::create_dir_all(models.join("x")).unwrap();
        let detour = models.join("x").join("..").join("m.gguf");
        let entries = scan(&models, &index_with(vec![detour]));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Local);
        assert_eq!(entries[0].id, local.to_str().unwrap());
    }

    #[cfg(windows)]
    #[test]
    fn referencia_con_otras_mayusculas_sale_como_local() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let local = write(&models, "m.gguf", &valid_model(1));
        let shouted = PathBuf::from(local.to_str().unwrap().to_uppercase());
        let entries = scan(&models, &index_with(vec![shouted]));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Local);
    }

    #[test]
    fn dos_referencias_al_mismo_split_salen_una_vez() {
        let base = tempfile::tempdir().unwrap();
        let dir = base.path().join("fuera");
        let first = write(&dir, "m-00001-of-00002.gguf", &valid_model(1));
        let second = write(&dir, "m-00002-of-00002.gguf", &valid_model(1));
        let entries = scan(
            &base.path().join("models"),
            &index_with(vec![first, second]),
        );
        assert_eq!(entries.len(), 1);
    }

    #[test]
    fn orden_estable() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "a.gguf", &valid_model(1));
        write(base.path(), "B.gguf", &valid_model(1));
        write(base.path(), "c.gguf", &valid_model(1));
        assert_eq!(names(&scan_dir(base.path())), vec!["a", "B", "c"]);
    }

    #[test]
    fn mismo_nombre_se_desempata_por_id() {
        let base = tempfile::tempdir().unwrap();
        write(base.path(), "z/m.gguf", &valid_model(1));
        write(base.path(), "a/m.gguf", &valid_model(1));
        let entries = scan_dir(base.path());
        assert!(entries[0].id < entries[1].id);
    }

    #[test]
    fn no_sigue_enlaces_a_directorios() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let target = base.path().join("destino");
        write(&target, "enlazado.gguf", &valid_model(1));
        fs::create_dir_all(&models).unwrap();
        assert!(
            link_dir(&target, &models.join("enlace")),
            "no se pudo crear el enlace de prueba"
        );
        assert!(scan_dir(&models).is_empty());
    }

    #[test]
    fn no_lista_enlaces_a_ficheros_dentro_de_models_dir() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let blob = write(base.path(), "blob", &valid_model(1));
        fs::create_dir_all(&models).unwrap();
        if !link_file(&blob, &models.join("enlazado.gguf")) {
            return;
        }
        write(&models, "real.gguf", &valid_model(1));
        assert_eq!(list_gguf_files(&models), vec![models.join("real.gguf")]);
    }

    #[test]
    fn referencia_a_split_enlazado_es_una_entrada() {
        let base = tempfile::tempdir().unwrap();
        let names = [
            "m-00001-of-00003.gguf",
            "m-00002-of-00003.gguf",
            "m-00003-of-00003.gguf",
        ];
        let Some(links) = link_blobs(base.path(), &names, &valid_model(1)) else {
            return;
        };
        let entries = scan(
            &base.path().join("models"),
            &index_with(vec![links[0].clone()]),
        );
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].shards, 3);
        assert_eq!(entries[0].files, links);
        assert_eq!(entries[0].status, ModelStatus::Ready);
    }

    #[test]
    fn shard_sin_hermanos_visibles_sale_incompleto() {
        let base = tempfile::tempdir().unwrap();
        let invisible = base.path().join("otra").join("m-00002-of-00003.gguf");
        let group = group_with_siblings(&invisible);
        assert_eq!(group.missing, vec![1, 3]);
    }

    #[cfg(unix)]
    fn link_dir(target: &Path, link: &Path) -> bool {
        std::os::unix::fs::symlink(target, link).is_ok()
    }

    /// Una *junction* (`mklink /J`) no exige privilegios, a diferencia del enlace simbólico.
    #[cfg(windows)]
    fn link_dir(target: &Path, link: &Path) -> bool {
        std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .output()
            .is_ok_and(|output| output.status.success())
    }
}
