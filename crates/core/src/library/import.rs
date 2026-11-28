//! Importación de un `.gguf` existente: copia al directorio de modelos o referencia.
use std::ffi::OsString;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

use serde::Deserialize;

use super::LibraryError;
use super::index::IndexStore;
use super::scan::group_with_siblings;
use crate::download::{DiskSpace, DownloadError, FailureKind, check_space};
use crate::gguf::read_summary;
use crate::hf::quant::strip_gguf_extension;

/// Subcarpeta de `models_dir` donde caen las copias: nunca coincide con el destino
/// de una descarga (`<owner>/<name>/...`).
const IMPORTED_DIR: &str = "imported";
const TEMP_SUFFIX: &str = ".importing";
const COPY_CHUNK_BYTES: usize = 1024 * 1024;
const VERBATIM_PREFIX: &str = r"\\?\";
const VERBATIM_UNC_PREFIX: &str = r"UNC\";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportMode {
    Copy,
    Reference,
}

/// Escritura inyectable para simular fallos de disco en los tests.
pub trait ImportFs {
    fn create_temp(&self, path: &Path) -> io::Result<Box<dyn Write>>;

    fn rename(&self, from: &Path, to: &Path) -> io::Result<()> {
        fs::rename(from, to)
    }
}

pub struct StdImportFs;

impl ImportFs for StdImportFs {
    /// Crea el temporal o lo trunca: con una sola importación a la vez, uno que
    /// ya exista es el resto de una caída.
    fn create_temp(&self, path: &Path) -> io::Result<Box<dyn Write>> {
        Ok(Box::new(fs::File::create(path)?))
    }
}

/// Decide qué avances de progreso merece la pena notificar.
pub struct ProgressStep {
    step: u64,
    last_bucket: Option<u64>,
}

impl ProgressStep {
    pub fn new(step: u64) -> Self {
        Self {
            step: step.max(1),
            last_bucket: None,
        }
    }

    /// Deja pasar el primer aviso, uno por cada múltiplo de `step` que se cruza y el final.
    pub fn should_emit(&mut self, copied: u64, total: u64) -> bool {
        let bucket = copied / self.step;
        let emit = copied >= total || self.last_bucket.is_none_or(|last| bucket > last);
        if emit {
            self.last_bucket = Some(bucket);
        }
        emit
    }
}

/// Ficheros que forman el modelo elegido: todos los shards de su grupo, ya validados.
pub fn resolve_import_set(path: &Path) -> Result<Vec<PathBuf>, LibraryError> {
    let has_gguf_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(strip_gguf_extension)
        .is_some();
    if !has_gguf_name {
        return Err(LibraryError::NotGgufFile);
    }
    if !path.is_file() {
        return Err(LibraryError::MissingFile);
    }
    let group = group_with_siblings(path);
    if !group.missing.is_empty() {
        return Err(LibraryError::MissingShards(group.missing));
    }
    for file in &group.files {
        read_summary(file)?;
    }
    Ok(group.files)
}

struct CopyJob {
    source: PathBuf,
    temp: PathBuf,
    dest: PathBuf,
}

/// Lo que esta importación ha dejado en disco, para deshacerlo si falla.
#[derive(Default)]
struct Staged {
    temps: Vec<PathBuf>,
    renamed: Vec<PathBuf>,
}

impl Staged {
    fn discard(&self) {
        for path in self.temps.iter().chain(&self.renamed) {
            // Limpieza de mejor esfuerzo: el error original es el que importa.
            let _ = fs::remove_file(path);
        }
    }
}

pub fn import_copy(
    set: &[PathBuf],
    models_dir: &Path,
    disk: &dyn DiskSpace,
    fs: &dyn ImportFs,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<(), LibraryError> {
    for file in set {
        if is_within(models_dir, file)? {
            return Err(LibraryError::AlreadyInLibrary);
        }
    }
    let imported_dir = models_dir.join(IMPORTED_DIR);
    let jobs = copy_jobs(set, &imported_dir)?;
    ensure_no_destination_exists(&jobs)?;
    let total = total_len(set)?;
    check_space(disk, &imported_dir, total).map_err(space_error)?;
    fs::create_dir_all(&imported_dir)?;
    let mut staged = Staged::default();
    let result = copy_and_publish(&jobs, total, fs, &mut on_progress, &mut staged);
    if result.is_err() {
        staged.discard();
    }
    result
}

fn copy_jobs(set: &[PathBuf], imported_dir: &Path) -> Result<Vec<CopyJob>, LibraryError> {
    set.iter()
        .map(|source| {
            let name = source.file_name().ok_or(LibraryError::NotGgufFile)?;
            let mut temp_name: OsString = name.to_owned();
            temp_name.push(TEMP_SUFFIX);
            Ok(CopyJob {
                source: source.clone(),
                temp: imported_dir.join(temp_name),
                dest: imported_dir.join(name),
            })
        })
        .collect()
}

/// `rename` sobrescribe en Windows y en POSIX, así que hay que mirar antes.
fn ensure_no_destination_exists(jobs: &[CopyJob]) -> Result<(), LibraryError> {
    match jobs
        .iter()
        .find(|job| fs::symlink_metadata(&job.dest).is_ok())
    {
        Some(job) => Err(LibraryError::AlreadyExists(file_name_text(&job.dest))),
        None => Ok(()),
    }
}

fn file_name_text(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn total_len(set: &[PathBuf]) -> Result<u64, LibraryError> {
    set.iter().try_fold(0u64, |total, file| {
        Ok(total.saturating_add(fs::metadata(file)?.len()))
    })
}

/// El mensaje de E/S es fijo: el original puede arrastrar rutas locales.
fn space_error(error: DownloadError) -> LibraryError {
    match error {
        DownloadError::Failed(FailureKind::InsufficientSpace { needed, available }) => {
            LibraryError::InsufficientSpace { needed, available }
        }
        _ => LibraryError::Io(io::Error::other("no se pudo consultar el espacio libre")),
    }
}

fn copy_and_publish(
    jobs: &[CopyJob],
    total: u64,
    fs: &dyn ImportFs,
    on_progress: &mut impl FnMut(u64, u64),
    staged: &mut Staged,
) -> Result<(), LibraryError> {
    on_progress(0, total);
    let mut copied = 0;
    for job in jobs {
        staged.temps.push(job.temp.clone());
        copied = copy_file(job, copied, total, fs, on_progress)?;
    }
    // Otro proceso pudo crear un destino mientras se copiaba.
    ensure_no_destination_exists(jobs)?;
    for job in jobs {
        fs.rename(&job.temp, &job.dest)?;
        staged.renamed.push(job.dest.clone());
    }
    Ok(())
}

/// Copia por bloques y devuelve el total acumulado tras este fichero.
fn copy_file(
    job: &CopyJob,
    mut copied: u64,
    total: u64,
    fs: &dyn ImportFs,
    on_progress: &mut impl FnMut(u64, u64),
) -> Result<u64, LibraryError> {
    let mut source = fs::File::open(&job.source)?;
    let mut sink = fs.create_temp(&job.temp)?;
    let mut buffer = vec![0u8; COPY_CHUNK_BYTES];
    loop {
        let read = read_chunk(&mut source, &mut buffer)?;
        if read == 0 {
            break;
        }
        sink.write_all(&buffer[..read])?;
        // El origen puede crecer durante la copia: el progreso no pasa del total.
        copied = copied.saturating_add(read as u64).min(total);
        on_progress(copied, total);
    }
    sink.flush()?;
    Ok(copied)
}

/// Llena `buffer` salvo al final del fichero, para que los bloques sean de tamaño fijo.
fn read_chunk(source: &mut impl Read, buffer: &mut [u8]) -> io::Result<usize> {
    let mut filled = 0;
    while filled < buffer.len() {
        let read = source.read(&mut buffer[filled..])?;
        if read == 0 {
            break;
        }
        filled += read;
    }
    Ok(filled)
}

/// Si `models_dir` no existe aún, nada puede estar dentro.
fn is_within(models_dir: &Path, file: &Path) -> io::Result<bool> {
    let Ok(root) = fs::canonicalize(models_dir) else {
        return Ok(false);
    };
    Ok(fs::canonicalize(file)?.starts_with(root))
}

/// Guarda solo el primer shard: el escaneo localiza el resto en su carpeta.
pub fn import_reference(
    set: &[PathBuf],
    models_dir: &Path,
    index_store: &mut IndexStore,
) -> Result<(), LibraryError> {
    let first = set.first().ok_or(LibraryError::MissingFile)?;
    if is_within(models_dir, first)? {
        return Ok(());
    }
    index_store.add(&normalize_reference(first)?)?;
    Ok(())
}

/// Canoniza la carpeta, no el fichero: así la misma ruta con otras mayúsculas o con `..`
/// no se duplica y un enlace (caché de Hugging Face) sigue siendo el enlace, no su blob.
fn normalize_reference(file: &Path) -> Result<PathBuf, LibraryError> {
    let name = file.file_name().ok_or(LibraryError::NotGgufFile)?;
    let dir = match file.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent,
        _ => Path::new("."),
    };
    Ok(strip_verbatim_prefix(fs::canonicalize(dir)?).join(name))
}

/// En Windows `canonicalize` antepone `\\?\`, que no queremos en la UI ni en el `id`.
fn strip_verbatim_prefix(path: PathBuf) -> PathBuf {
    let Some(rest) = path
        .to_str()
        .and_then(|text| text.strip_prefix(VERBATIM_PREFIX))
    else {
        return path;
    };
    if let Some(unc) = rest.strip_prefix(VERBATIM_UNC_PREFIX) {
        return PathBuf::from(format!(r"\\{unc}"));
    }
    if rest.as_bytes().get(1) == Some(&b':') {
        return PathBuf::from(rest);
    }
    path
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::download::FakeDiskSpace;
    use crate::gguf::GgufError;
    use crate::gguf::test_support::{GgufBuilder, TestValue};
    use crate::library::entry::{ModelStatus, Origin};
    use crate::library::index::LibraryIndex;
    use crate::library::scan::scan;
    use crate::library::test_support::link_blobs;

    const MIB: usize = 1024 * 1024;
    const GIB: u64 = 1024 * 1024 * 1024;

    /// GGUF válido con `data_len` bytes de datos de tensor (F32 de 4 parámetros).
    fn valid_model(data_len: usize) -> Vec<u8> {
        GgufBuilder::v3()
            .kv("general.architecture", TestValue::Str("llama".to_string()))
            .tensor_with("t", &[4], 0, 0)
            .tensor_data(data_len)
            .build()
    }

    fn write(dir: &Path, name: &str, bytes: &[u8]) -> PathBuf {
        fs::create_dir_all(dir).unwrap();
        let path = dir.join(name);
        fs::write(&path, bytes).unwrap();
        path
    }

    fn names_in(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .map(|children| {
                children
                    .flatten()
                    .map(|child| child.file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }

    fn imported(models: &Path) -> PathBuf {
        models.join("imported")
    }

    fn roomy_disk() -> FakeDiskSpace {
        FakeDiskSpace(Some(100 * GIB))
    }

    fn copy_with(set: &[PathBuf], models: &Path, fs: &dyn ImportFs) -> Result<(), LibraryError> {
        import_copy(set, models, &roomy_disk(), fs, |_, _| {})
    }

    fn copy(set: &[PathBuf], models: &Path) -> Result<(), LibraryError> {
        copy_with(set, models, &StdImportFs)
    }

    fn split_set(dir: &Path, total: u32) -> Vec<PathBuf> {
        (1..=total)
            .map(|index| {
                write(
                    dir,
                    &format!("m-{index:05}-of-{total:05}.gguf"),
                    &valid_model(64),
                )
            })
            .collect()
    }

    /// Falla al escribir más de `limit` bytes en un temporal cuyo nombre contiene `name_part`.
    struct FailingWriteFs {
        limit: u64,
        name_part: &'static str,
    }

    struct LimitedWriter {
        file: fs::File,
        remaining: u64,
    }

    impl Write for LimitedWriter {
        fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
            if buf.len() as u64 > self.remaining {
                return Err(io::Error::other("disco lleno simulado"));
            }
            self.remaining -= buf.len() as u64;
            self.file.write(buf)
        }

        fn flush(&mut self) -> io::Result<()> {
            self.file.flush()
        }
    }

    impl ImportFs for FailingWriteFs {
        fn create_temp(&self, path: &Path) -> io::Result<Box<dyn Write>> {
            let file = fs::File::create(path)?;
            let remaining = if path.to_string_lossy().contains(self.name_part) {
                self.limit
            } else {
                u64::MAX
            };
            Ok(Box::new(LimitedWriter { file, remaining }))
        }
    }

    /// Falla al renombrar hacia un destino cuyo nombre contiene `name_part`.
    struct FailingRenameFs {
        name_part: &'static str,
    }

    impl ImportFs for FailingRenameFs {
        fn create_temp(&self, path: &Path) -> io::Result<Box<dyn Write>> {
            StdImportFs.create_temp(path)
        }

        fn rename(&self, from: &Path, to: &Path) -> io::Result<()> {
            if to.to_string_lossy().contains(self.name_part) {
                return Err(io::Error::other("rename simulado"));
            }
            fs::rename(from, to)
        }
    }

    /// Crea el destino definitivo mientras se copia, como haría otro proceso.
    struct RacingFs {
        racer: Vec<u8>,
    }

    impl ImportFs for RacingFs {
        fn create_temp(&self, path: &Path) -> io::Result<Box<dyn Write>> {
            let temp_name = path.to_string_lossy();
            let dest = temp_name.strip_suffix(".importing").unwrap_or(&temp_name);
            fs::write(dest, &self.racer)?;
            StdImportFs.create_temp(path)
        }
    }

    #[test]
    fn copia_byte_a_byte() {
        let base = tempfile::tempdir().unwrap();
        let bytes = valid_model(3 * MIB);
        let source = write(&base.path().join("fuera"), "m.gguf", &bytes);
        let models = base.path().join("models");
        copy(std::slice::from_ref(&source), &models).unwrap();
        assert_eq!(fs::read(imported(&models).join("m.gguf")).unwrap(), bytes);
        assert_eq!(fs::read(source).unwrap(), bytes);
        assert_eq!(names_in(&imported(&models)), vec!["m.gguf"]);
    }

    #[test]
    fn progreso_monotono_y_final() {
        let base = tempfile::tempdir().unwrap();
        let bytes = valid_model(3 * MIB);
        let len = bytes.len() as u64;
        let source = write(&base.path().join("fuera"), "m.gguf", &bytes);
        let mut calls = Vec::new();
        import_copy(
            &[source],
            &base.path().join("models"),
            &roomy_disk(),
            &StdImportFs,
            |copied, total| calls.push((copied, total)),
        )
        .unwrap();
        assert!(calls.len() >= 4);
        assert!(calls.windows(2).all(|pair| pair[0].0 <= pair[1].0));
        assert!(calls.iter().all(|(_, total)| *total == len));
        assert_eq!(calls.first(), Some(&(0, len)));
        assert_eq!(calls.last(), Some(&(len, len)));
    }

    #[test]
    fn progreso_acumula_sobre_todos_los_shards() {
        let base = tempfile::tempdir().unwrap();
        let set = split_set(&base.path().join("fuera"), 2);
        let one = fs::metadata(&set[0]).unwrap().len();
        let mut calls = Vec::new();
        import_copy(
            &set,
            &base.path().join("models"),
            &roomy_disk(),
            &StdImportFs,
            |copied, total| calls.push((copied, total)),
        )
        .unwrap();
        assert_eq!(calls.first(), Some(&(0, 2 * one)));
        assert!(calls.contains(&(one, 2 * one)));
        assert_eq!(calls.last(), Some(&(2 * one, 2 * one)));
    }

    #[test]
    fn copia_aparece_como_local() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let models = base.path().join("models");
        copy(&[source], &models).unwrap();
        let entries = scan(&models, &LibraryIndex::default());
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Local);
        assert_eq!(entries[0].status, ModelStatus::Ready);
    }

    #[test]
    fn no_sobrescribe_existente() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let models = base.path().join("models");
        let existing = write(&imported(&models), "m.gguf", b"otro contenido");
        let mut calls = 0;
        let result = import_copy(&[source], &models, &roomy_disk(), &StdImportFs, |_, _| {
            calls += 1
        });
        assert_eq!(calls, 0, "no debe empezar a copiar");
        assert!(matches!(result, Err(LibraryError::AlreadyExists(name)) if name == "m.gguf"));
        assert_eq!(fs::read(existing).unwrap(), b"otro contenido");
        assert_eq!(names_in(&imported(&models)), vec!["m.gguf"]);
    }

    #[test]
    fn sin_espacio_no_copia() {
        let base = tempfile::tempdir().unwrap();
        let bytes = valid_model(3 * MIB);
        let len = bytes.len() as u64;
        let source = write(&base.path().join("fuera"), "m.gguf", &bytes);
        let models = base.path().join("models");
        let result = import_copy(
            &[source],
            &models,
            &FakeDiskSpace(Some(GIB)),
            &StdImportFs,
            |_, _| {},
        );
        assert!(matches!(
            result,
            Err(LibraryError::InsufficientSpace { needed, available })
                if needed == len + 1_073_741_824 && available == 1_073_741_824
        ));
        assert!(names_in(&imported(&models)).is_empty());
    }

    #[test]
    fn error_al_consultar_el_espacio_es_io_sin_detalle() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let models = base.path().join("models");
        let result = import_copy(
            &[source],
            &models,
            &FakeDiskSpace(None),
            &StdImportFs,
            |_, _| {},
        );
        assert!(matches!(result, Err(LibraryError::Io(_))));
        assert!(names_in(&imported(&models)).is_empty());
    }

    #[test]
    fn space_error_descarta_el_mensaje_original() {
        let original = DownloadError::Failed(FailureKind::Io {
            message: r"C:\secreto\ruta".to_string(),
        });
        let error = space_error(original);
        let source = std::error::Error::source(&error).map(ToString::to_string);
        assert_eq!(
            source.as_deref(),
            Some("no se pudo consultar el espacio libre")
        );
    }

    #[test]
    fn progreso_no_pasa_del_total_si_el_origen_crece() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let jobs = copy_jobs(std::slice::from_ref(&source), &base.path().join("models")).unwrap();
        fs::create_dir_all(base.path().join("models")).unwrap();
        let mut calls = Vec::new();
        let total = fs::metadata(&source).unwrap().len() - 10;
        copy_file(&jobs[0], 0, total, &StdImportFs, &mut |copied, total| {
            calls.push((copied, total))
        })
        .unwrap();
        assert_eq!(calls.last(), Some(&(total, total)));
    }

    #[test]
    fn fallo_a_mitad_no_deja_temporales() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(3 * MIB));
        let models = base.path().join("models");
        let failing = FailingWriteFs {
            limit: MIB as u64,
            name_part: "m.gguf",
        };
        let result = copy_with(&[source], &models, &failing);
        assert!(matches!(result, Err(LibraryError::Io(_))));
        assert!(names_in(&imported(&models)).is_empty());
    }

    #[test]
    fn fallo_en_segundo_shard_revierte_el_primero() {
        let base = tempfile::tempdir().unwrap();
        let set = split_set(&base.path().join("fuera"), 2);
        let models = base.path().join("models");
        let failing = FailingWriteFs {
            limit: 10,
            name_part: "-00002-of-",
        };
        let result = copy_with(&set, &models, &failing);
        assert!(matches!(result, Err(LibraryError::Io(_))));
        assert!(names_in(&imported(&models)).is_empty());
    }

    #[test]
    fn fallo_al_renombrar_revierte_los_finales() {
        let base = tempfile::tempdir().unwrap();
        let set = split_set(&base.path().join("fuera"), 3);
        let models = base.path().join("models");
        let failing = FailingRenameFs {
            name_part: "-00003-of-",
        };
        let result = copy_with(&set, &models, &failing);
        assert!(matches!(result, Err(LibraryError::Io(_))));
        assert!(names_in(&imported(&models)).is_empty());
    }

    #[test]
    fn destino_aparecido_durante_la_copia_no_se_pisa() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let models = base.path().join("models");
        let racing = RacingFs {
            racer: b"de otro proceso".to_vec(),
        };
        let result = copy_with(&[source], &models, &racing);
        assert!(matches!(result, Err(LibraryError::AlreadyExists(name)) if name == "m.gguf"));
        assert_eq!(
            fs::read(imported(&models).join("m.gguf")).unwrap(),
            b"de otro proceso"
        );
        assert_eq!(names_in(&imported(&models)), vec!["m.gguf"]);
    }

    #[test]
    fn temporal_huerfano_se_sobrescribe() {
        let base = tempfile::tempdir().unwrap();
        let bytes = valid_model(64);
        let source = write(&base.path().join("fuera"), "m.gguf", &bytes);
        let models = base.path().join("models");
        write(&imported(&models), "m.gguf.importing", &[7u8; 4 * 1024]);
        copy(&[source], &models).unwrap();
        assert_eq!(fs::read(imported(&models).join("m.gguf")).unwrap(), bytes);
        assert_eq!(names_in(&imported(&models)), vec!["m.gguf"]);
    }

    #[test]
    fn importa_todos_los_shards() {
        let base = tempfile::tempdir().unwrap();
        let chosen = split_set(&base.path().join("fuera"), 3)[1].clone();
        let set = resolve_import_set(&chosen).unwrap();
        assert_eq!(set.len(), 3);
        let models = base.path().join("models");
        copy(&set, &models).unwrap();
        assert_eq!(
            names_in(&imported(&models)),
            vec![
                "m-00001-of-00003.gguf",
                "m-00002-of-00003.gguf",
                "m-00003-of-00003.gguf"
            ]
        );
    }

    #[test]
    fn shards_incompletos_se_rechazan() {
        let base = tempfile::tempdir().unwrap();
        let dir = base.path().join("fuera");
        write(&dir, "m-00001-of-00003.gguf", &valid_model(64));
        let second = write(&dir, "m-00002-of-00003.gguf", &valid_model(64));
        let result = resolve_import_set(&second);
        assert!(matches!(result, Err(LibraryError::MissingShards(missing)) if missing == vec![3]));
        assert!(!base.path().join("models").exists());
    }

    #[test]
    fn shard_invalido_del_grupo_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let dir = base.path().join("fuera");
        let first = write(&dir, "m-00001-of-00002.gguf", &valid_model(64));
        let mut broken = valid_model(16);
        broken.pop();
        write(&dir, "m-00002-of-00002.gguf", &broken);
        assert!(matches!(
            resolve_import_set(&first),
            Err(LibraryError::InvalidGguf(GgufError::Truncated { .. }))
        ));
    }

    #[test]
    fn fichero_invalido_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let mut bytes = valid_model(64);
        bytes[..4].copy_from_slice(b"XXXX");
        let source = write(base.path(), "m.gguf", &bytes);
        assert!(matches!(
            resolve_import_set(&source),
            Err(LibraryError::InvalidGguf(GgufError::NotGguf))
        ));
    }

    #[test]
    fn extension_no_gguf_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let source = write(base.path(), "modelo.bin", &valid_model(64));
        assert!(matches!(
            resolve_import_set(&source),
            Err(LibraryError::NotGgufFile)
        ));
    }

    #[test]
    fn fichero_inexistente_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        assert!(matches!(
            resolve_import_set(&base.path().join("no-existe.gguf")),
            Err(LibraryError::MissingFile)
        ));
    }

    #[test]
    fn fichero_unico_resuelve_a_si_mismo() {
        let base = tempfile::tempdir().unwrap();
        let source = write(base.path(), "m.gguf", &valid_model(64));
        write(base.path(), "otro.gguf", &valid_model(64));
        assert_eq!(resolve_import_set(&source).unwrap(), vec![source]);
    }

    #[test]
    fn origen_dentro_de_models_dir_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let inside = write(&models, "m.gguf", &valid_model(64));
        let result = copy(&[inside], &models);
        assert!(matches!(result, Err(LibraryError::AlreadyInLibrary)));
        assert!(!imported(&models).exists());
    }

    const SHARD_NAMES: [&str; 3] = [
        "m-00001-of-00003.gguf",
        "m-00002-of-00003.gguf",
        "m-00003-of-00003.gguf",
    ];

    #[test]
    fn importa_todos_los_shards_aunque_sean_enlaces() {
        let base = tempfile::tempdir().unwrap();
        let Some(links) = link_blobs(base.path(), &SHARD_NAMES, &valid_model(64)) else {
            return;
        };
        let set = resolve_import_set(&links[1]).unwrap();
        assert_eq!(set, links);
        let models = base.path().join("models");
        copy(&set, &models).unwrap();
        assert_eq!(names_in(&imported(&models)), SHARD_NAMES);
    }

    #[test]
    fn shard_enlazado_de_grupo_incompleto_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let Some(links) = link_blobs(base.path(), &SHARD_NAMES[..2], &valid_model(64)) else {
            return;
        };
        let result = resolve_import_set(&links[1]);
        assert!(matches!(result, Err(LibraryError::MissingShards(missing)) if missing == vec![3]));
    }

    #[test]
    fn shard_sin_hermanos_visibles_no_es_fichero_unico() {
        let base = tempfile::tempdir().unwrap();
        let alone = write(base.path(), SHARD_NAMES[1], &valid_model(64));
        let result = resolve_import_set(&alone);
        assert!(
            matches!(result, Err(LibraryError::MissingShards(missing)) if missing == vec![1, 3])
        );
    }

    #[test]
    fn referencia_a_enlace_guarda_la_ruta_del_enlace() {
        let base = tempfile::tempdir().unwrap();
        let Some(links) = link_blobs(base.path(), &SHARD_NAMES, &valid_model(64)) else {
            return;
        };
        let mut index_store = store(base.path());
        import_reference(&links, &base.path().join("models"), &mut index_store).unwrap();
        let references = &index_store.index().references;
        assert_eq!(references.len(), 1);
        assert_eq!(references[0].file_name(), links[0].file_name());
        let entries = scan(&base.path().join("models"), index_store.index());
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].shards, 3);
        assert_eq!(entries[0].status, ModelStatus::Ready);
    }

    fn store(base: &Path) -> IndexStore {
        IndexStore::load(base.join("data")).unwrap()
    }

    #[test]
    fn referencia_se_anade_al_indice() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let models = base.path().join("models");
        let mut index_store = store(base.path());
        import_reference(std::slice::from_ref(&source), &models, &mut index_store).unwrap();
        let references = &index_store.index().references;
        assert_eq!(references.len(), 1);
        assert_eq!(references[0].file_name(), source.file_name());
        let entries = scan(&models, index_store.index());
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].origin, Origin::Referenced);
        assert_eq!(entries[0].status, ModelStatus::Ready);
        assert!(!models.exists());
    }

    #[test]
    fn referencia_duplicada_no_se_repite() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let models = base.path().join("models");
        let mut index_store = store(base.path());
        import_reference(std::slice::from_ref(&source), &models, &mut index_store).unwrap();
        import_reference(&[source], &models, &mut index_store).unwrap();
        assert_eq!(index_store.index().references.len(), 1);
    }

    #[test]
    fn referencia_con_otra_forma_de_la_ruta_no_se_duplica() {
        let base = tempfile::tempdir().unwrap();
        let source = write(&base.path().join("fuera"), "m.gguf", &valid_model(64));
        let roundabout = base
            .path()
            .join("fuera")
            .join("..")
            .join("fuera")
            .join("m.gguf");
        let models = base.path().join("models");
        let mut index_store = store(base.path());
        import_reference(&[source], &models, &mut index_store).unwrap();
        import_reference(&[roundabout], &models, &mut index_store).unwrap();
        let references = &index_store.index().references;
        assert_eq!(references.len(), 1);
        assert!(!references[0].to_string_lossy().contains(".."));
        assert!(!references[0].to_string_lossy().starts_with(r"\\?\"));
    }

    #[test]
    fn referencia_de_split_guarda_solo_el_primer_shard() {
        let base = tempfile::tempdir().unwrap();
        let set = split_set(&base.path().join("fuera"), 2);
        let mut index_store = store(base.path());
        import_reference(&set, &base.path().join("models"), &mut index_store).unwrap();
        let references = &index_store.index().references;
        assert_eq!(references.len(), 1);
        assert_eq!(
            references[0].file_name().unwrap().to_str().unwrap(),
            "m-00001-of-00002.gguf"
        );
    }

    #[test]
    fn referencia_dentro_de_models_dir_no_se_anade() {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        let inside = write(&models, "m.gguf", &valid_model(64));
        let mut index_store = store(base.path());
        import_reference(&[inside], &models, &mut index_store).unwrap();
        assert!(index_store.index().references.is_empty());
    }

    #[test]
    fn modo_importacion_desde_json() {
        assert_eq!(
            serde_json::from_str::<ImportMode>("\"copy\"").unwrap(),
            ImportMode::Copy
        );
        assert_eq!(
            serde_json::from_str::<ImportMode>("\"reference\"").unwrap(),
            ImportMode::Reference
        );
        assert!(serde_json::from_str::<ImportMode>("\"move\"").is_err());
    }

    #[test]
    fn progreso_se_limita_por_paso() {
        let mut step = ProgressStep::new(MIB as u64);
        let total = 3 * MIB as u64;
        let emitted: Vec<u64> = [0, MIB / 2, MIB, MIB + MIB / 2, 3 * MIB]
            .into_iter()
            .map(|copied| copied as u64)
            .filter(|copied| step.should_emit(*copied, total))
            .collect();
        assert_eq!(emitted, vec![0, 1_048_576, 3_145_728]);
    }

    #[test]
    fn paso_cero_no_entra_en_panico() {
        let mut step = ProgressStep::new(0);
        assert!(step.should_emit(0, 10));
        assert!(step.should_emit(5, 10));
    }

    #[test]
    fn el_final_se_emite_aunque_no_cruce_un_multiplo() {
        let mut step = ProgressStep::new(1_048_576);
        assert!(step.should_emit(0, 100));
        assert!(!step.should_emit(50, 100));
        assert!(step.should_emit(100, 100));
    }

    #[test]
    fn quita_el_prefijo_verbatim_de_windows() {
        assert_eq!(
            strip_verbatim_prefix(PathBuf::from(r"\\?\C:\Modelos\m.gguf")),
            PathBuf::from(r"C:\Modelos\m.gguf")
        );
        assert_eq!(
            strip_verbatim_prefix(PathBuf::from(r"\\?\UNC\srv\share\m.gguf")),
            PathBuf::from(r"\\srv\share\m.gguf")
        );
        assert_eq!(
            strip_verbatim_prefix(PathBuf::from("modelos").join("m.gguf")),
            PathBuf::from("modelos").join("m.gguf")
        );
    }
}
