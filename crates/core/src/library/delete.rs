//! Borrado de un modelo de la biblioteca.
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::LibraryError;
use super::entry::Origin;
use super::index::{IndexStore, LibraryIndex};
use super::scan::{canonical_paths, resolves_to_any, scan};

/// Solo actúa sobre un `id` que aparece en un escaneo nuevo, así que la UI no
/// puede pedir que se borre una ruta cualquiera.
pub fn delete_model(
    id: &str,
    models_dir: &Path,
    index_store: &mut IndexStore,
) -> Result<(), LibraryError> {
    let entry = scan(models_dir, index_store.index())
        .into_iter()
        .find(|entry| entry.id == id)
        .ok_or(LibraryError::UnknownModel)?;
    match entry.origin {
        Origin::Local => delete_local(&entry.files, models_dir, index_store),
        Origin::Referenced => forget_references(&entry.files, index_store),
    }
}

fn delete_local(
    files: &[PathBuf],
    models_dir: &Path,
    index_store: &mut IndexStore,
) -> Result<(), LibraryError> {
    ensure_within(models_dir, files)?;
    // Antes de borrar: un fichero que ya no existe no tiene ruta canónica.
    let mut references = references_to(files, index_store.index());
    let result = remove_files(files, |path| fs::remove_file(path));
    for file in files {
        prune_empty_dirs(models_dir, file);
    }
    references.retain(|reference| !reference.exists());
    let forgotten = forget_references(&references, index_store);
    result.and(forgotten)
}

/// Referencias del índice a alguno de `files`, aunque estén escritas de otra forma.
fn references_to(files: &[PathBuf], index: &LibraryIndex) -> Vec<PathBuf> {
    let targets = canonical_paths(files);
    index
        .references
        .iter()
        .filter(|reference| files.contains(reference) || resolves_to_any(reference, &targets))
        .cloned()
        .collect()
}

/// El índice puede guardar cualquier shard del grupo, no solo el primero.
fn forget_references(files: &[PathBuf], index_store: &mut IndexStore) -> Result<(), LibraryError> {
    index_store.remove_all(files)?;
    Ok(())
}

/// Cada fichero, ya con enlaces y `..` resueltos, debe colgar de `models_dir`. Uno que ya no
/// existe se da por borrado.
///
/// Limitación aceptada (TOCTOU): si entre esta comprobación y el borrado se cambia una
/// subcarpeta por una *junction* o un enlace, se borra fuera de `models_dir`.
fn ensure_within(models_dir: &Path, files: &[PathBuf]) -> Result<(), LibraryError> {
    let root = fs::canonicalize(models_dir)?;
    for file in files {
        match fs::canonicalize(file) {
            Ok(path) if !path.starts_with(&root) => return Err(LibraryError::OutsideModelsDir),
            Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    Ok(())
}

/// Intenta borrar todos los ficheros aunque alguno falle.
fn remove_files(
    files: &[PathBuf],
    remove: impl Fn(&Path) -> io::Result<()>,
) -> Result<(), LibraryError> {
    let remaining = files
        .iter()
        .filter(|file| remove(file).is_err_and(|error| error.kind() != io::ErrorKind::NotFound))
        .count();
    if remaining == 0 {
        Ok(())
    } else {
        Err(LibraryError::PartialDelete { remaining })
    }
}

/// Sube desde la carpeta del fichero quitando carpetas vacías; `models_dir` nunca.
fn prune_empty_dirs(models_dir: &Path, file: &Path) {
    let mut dir = file.parent();
    while let Some(current) = dir {
        if current == models_dir || !current.starts_with(models_dir) {
            return;
        }
        // `remove_dir` falla si la carpeta no está vacía: ahí termina la poda.
        if fs::remove_dir(current).is_err() {
            return;
        }
        dir = current.parent();
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::gguf::test_support::{GgufBuilder, TestValue};

    fn valid_model() -> Vec<u8> {
        GgufBuilder::v3()
            .kv("general.architecture", TestValue::Str("llama".to_string()))
            .tensor_with("t", &[4], 0, 0)
            .tensor_data(16)
            .build()
    }

    fn write(dir: &Path, relative: &str, bytes: &[u8]) -> PathBuf {
        let path = relative
            .split('/')
            .fold(dir.to_path_buf(), |path, part| path.join(part));
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, bytes).unwrap();
        path
    }

    fn id_of(path: &Path) -> String {
        path.to_str().unwrap().to_owned()
    }

    struct Fixture {
        base: tempfile::TempDir,
        models: PathBuf,
        store: IndexStore,
    }

    fn fixture() -> Fixture {
        let base = tempfile::tempdir().unwrap();
        let models = base.path().join("models");
        fs::create_dir_all(&models).unwrap();
        let store = IndexStore::load(base.path().join("data")).unwrap();
        Fixture {
            base,
            models,
            store,
        }
    }

    #[test]
    fn borra_todos_los_shards() {
        let mut fx = fixture();
        let shards = [
            write(&fx.models, "m-00001-of-00003.gguf", &valid_model()),
            write(&fx.models, "m-00002-of-00003.gguf", &valid_model()),
            write(&fx.models, "m-00003-of-00003.gguf", &valid_model()),
        ];
        let other = write(&fx.models, "otro.gguf", &valid_model());
        delete_model(&id_of(&shards[0]), &fx.models, &mut fx.store).unwrap();
        assert!(shards.iter().all(|shard| !shard.exists()));
        assert!(other.exists());
    }

    #[test]
    fn borra_modelo_de_un_fichero() {
        let mut fx = fixture();
        let model = write(&fx.models, "m.gguf", &valid_model());
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(!model.exists());
    }

    #[test]
    fn id_desconocido_no_toca_nada() {
        let mut fx = fixture();
        let stranger = write(&fx.base.path().join("fuera"), "x.gguf", &valid_model());
        let inside = write(&fx.models, "m.gguf", &valid_model());
        let result = delete_model(&id_of(&stranger), &fx.models, &mut fx.store);
        assert!(matches!(result, Err(LibraryError::UnknownModel)));
        assert!(stranger.exists());
        assert!(inside.exists());
    }

    #[test]
    fn referencia_solo_sale_del_indice() {
        let mut fx = fixture();
        let model = write(&fx.base.path().join("fuera"), "r.gguf", &valid_model());
        fx.store.add(&model).unwrap();
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(model.exists());
        let reloaded = IndexStore::load(fx.base.path().join("data")).unwrap();
        assert!(reloaded.index().references.is_empty());
    }

    #[test]
    fn referencia_a_un_shard_posterior_sale_del_indice() {
        let mut fx = fixture();
        let dir = fx.base.path().join("fuera");
        let first = write(&dir, "m-00001-of-00002.gguf", &valid_model());
        let second = write(&dir, "m-00002-of-00002.gguf", &valid_model());
        fx.store.add(&second).unwrap();
        delete_model(&id_of(&first), &fx.models, &mut fx.store).unwrap();
        assert!(first.exists() && second.exists());
        assert!(fx.store.index().references.is_empty());
    }

    #[test]
    fn referencia_desaparecida_se_puede_quitar() {
        let mut fx = fixture();
        let gone = fx.base.path().join("fuera").join("fantasma.gguf");
        fx.store.add(&gone).unwrap();
        delete_model(&id_of(&gone), &fx.models, &mut fx.store).unwrap();
        assert!(fx.store.index().references.is_empty());
    }

    #[test]
    fn borra_carpetas_vacias_resultantes() {
        let mut fx = fixture();
        let model = write(&fx.models, "org/repo/m.gguf", &valid_model());
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(!fx.models.join("org").join("repo").exists());
        assert!(!fx.models.join("org").exists());
        assert!(fx.models.exists());
    }

    #[test]
    fn borrar_el_unico_modelo_no_borra_models_dir() {
        let mut fx = fixture();
        let model = write(&fx.models, "m.gguf", &valid_model());
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(fx.models.is_dir());
    }

    #[test]
    fn no_borra_carpeta_con_otros_ficheros() {
        let mut fx = fixture();
        let model = write(&fx.models, "org/m.gguf", &valid_model());
        let part = write(&fx.models, "org/m.gguf.part", b"parcial");
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(fx.models.join("org").is_dir());
        assert!(part.exists());
    }

    #[test]
    fn modelo_invalido_tambien_se_puede_borrar() {
        let mut fx = fixture();
        let mut bytes = valid_model();
        bytes.pop();
        let model = write(&fx.models, "roto.gguf", &bytes);
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(!model.exists());
    }

    #[test]
    fn split_incompleto_se_borra_entero() {
        let mut fx = fixture();
        let first = write(&fx.models, "m-00001-of-00003.gguf", &valid_model());
        let third = write(&fx.models, "m-00003-of-00003.gguf", &valid_model());
        delete_model(&id_of(&first), &fx.models, &mut fx.store).unwrap();
        assert!(!first.exists() && !third.exists());
    }

    fn reloaded_references(fx: &Fixture) -> Vec<PathBuf> {
        let reloaded = IndexStore::load(fx.base.path().join("data")).unwrap();
        reloaded.index().references.clone()
    }

    #[test]
    fn borrar_local_que_estaba_referenciado_lo_quita_del_indice() {
        let mut fx = fixture();
        let model = write(&fx.models, "m.gguf", &valid_model());
        fx.store.add(&model).unwrap();
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(!model.exists());
        assert!(reloaded_references(&fx).is_empty());
    }

    #[test]
    fn borrar_local_quita_su_referencia_escrita_de_otra_forma() {
        let mut fx = fixture();
        let model = write(&fx.models, "m.gguf", &valid_model());
        fs::create_dir_all(fx.models.join("x")).unwrap();
        fx.store
            .add(&fx.models.join("x").join("..").join("m.gguf"))
            .unwrap();
        delete_model(&id_of(&model), &fx.models, &mut fx.store).unwrap();
        assert!(!model.exists());
        assert!(reloaded_references(&fx).is_empty());
    }

    #[test]
    fn shard_desaparecido_no_impide_borrar_los_demas() {
        let mut fx = fixture();
        let present = write(&fx.models, "a.gguf", b"a");
        let gone = fx.models.join("b.gguf");
        fx.store.add(&gone).unwrap();
        delete_local(&[present.clone(), gone], &fx.models, &mut fx.store).unwrap();
        assert!(!present.exists());
        assert!(reloaded_references(&fx).is_empty());
    }

    #[test]
    fn un_fallo_al_escribir_el_indice_tras_borrar_es_error_de_io() {
        let mut fx = fixture();
        let model = write(&fx.models, "m.gguf", &valid_model());
        fx.store.add(&model).unwrap();
        // Una carpeta donde va el temporal impide reescribir el índice en cualquier sistema.
        fs::create_dir(fx.base.path().join("data").join("library.json.tmp")).unwrap();
        let result = delete_model(&id_of(&model), &fx.models, &mut fx.store);
        assert!(matches!(result, Err(LibraryError::Io(_))));
        assert!(!model.exists());
        assert_eq!(fx.store.index().references, vec![model]);
    }

    /// `remove_file` no borra carpetas: fuerza un borrado parcial en cualquier sistema.
    #[test]
    fn borrado_parcial_conserva_la_referencia_de_lo_que_queda() {
        let mut fx = fixture();
        let file = write(&fx.models, "a.gguf", b"a");
        let undeletable = fx.models.join("b.gguf");
        fs::create_dir_all(&undeletable).unwrap();
        fx.store.add(&file).unwrap();
        fx.store.add(&undeletable).unwrap();
        let result = delete_local(&[file, undeletable.clone()], &fx.models, &mut fx.store);
        assert!(matches!(
            result,
            Err(LibraryError::PartialDelete { remaining: 1 })
        ));
        assert_eq!(reloaded_references(&fx), vec![undeletable]);
    }

    #[test]
    fn borra_split_en_org_repo_y_poda_carpetas() {
        let mut fx = fixture();
        let shards = [1, 2, 3].map(|index| {
            let name = format!("org/repo/m-0000{index}-of-00003.gguf");
            write(&fx.models, &name, &valid_model())
        });
        delete_model(&id_of(&shards[0]), &fx.models, &mut fx.store).unwrap();
        assert!(shards.iter().all(|shard| !shard.exists()));
        assert!(!fx.models.join("org").join("repo").exists());
        assert!(!fx.models.join("org").exists());
        assert!(fx.models.is_dir());
    }

    #[test]
    fn fuera_de_models_dir_se_rechaza_con_un_dotdot() {
        let fx = fixture();
        let outside = write(&fx.base.path().join("fuera"), "x.gguf", &valid_model());
        let sneaky = fx.models.join("..").join("fuera").join("x.gguf");
        let result = ensure_within(&fx.models, &[sneaky]);
        assert!(matches!(result, Err(LibraryError::OutsideModelsDir)));
        assert!(outside.exists());
    }

    #[test]
    fn fuera_de_models_dir_se_rechaza_a_traves_de_un_enlace() {
        let fx = fixture();
        let outside = write(&fx.base.path().join("fuera"), "x.gguf", &valid_model());
        assert!(
            link_dir(&fx.base.path().join("fuera"), &fx.models.join("enlace")),
            "no se pudo crear el enlace de prueba"
        );
        let through_link = fx.models.join("enlace").join("x.gguf");
        let result = ensure_within(&fx.models, &[through_link]);
        assert!(matches!(result, Err(LibraryError::OutsideModelsDir)));
        assert!(outside.exists());
    }

    #[test]
    fn dentro_de_models_dir_se_acepta() {
        let fx = fixture();
        let inside = write(&fx.models, "org/m.gguf", &valid_model());
        assert!(ensure_within(&fx.models, &[inside]).is_ok());
    }

    #[test]
    fn un_hermano_con_el_mismo_prefijo_no_cuenta_como_dentro() {
        let fx = fixture();
        let sibling = write(fx.base.path(), "models-extra/x.gguf", &valid_model());
        let result = ensure_within(&fx.models, &[sibling]);
        assert!(matches!(result, Err(LibraryError::OutsideModelsDir)));
    }

    #[test]
    fn un_fichero_inexistente_se_da_por_borrado() {
        let fx = fixture();
        let result = ensure_within(&fx.models, &[fx.models.join("no-existe.gguf")]);
        assert!(result.is_ok());
    }

    /// Un NUL en la ruta es un fallo distinto de «no existe» en Windows y en Unix.
    #[test]
    fn un_error_distinto_de_no_existir_es_error_de_io() {
        let fx = fixture();
        let result = ensure_within(&fx.models, &[fx.models.join("a\0.gguf")]);
        assert!(matches!(result, Err(LibraryError::Io(_))));
    }

    #[test]
    fn borrado_parcial_sigue_con_los_demas_y_cuenta_los_que_quedan() {
        let fx = fixture();
        let files = [
            write(&fx.models, "a.gguf", b"a"),
            write(&fx.models, "b.gguf", b"b"),
            write(&fx.models, "c.gguf", b"c"),
        ];
        let result = remove_files(&files, |path| {
            if path == files[1] {
                Err(io::Error::other("bloqueado"))
            } else {
                fs::remove_file(path)
            }
        });
        assert!(matches!(
            result,
            Err(LibraryError::PartialDelete { remaining: 1 })
        ));
        assert!(!files[0].exists() && files[1].exists() && !files[2].exists());
    }

    #[test]
    fn borrado_completo_es_ok() {
        let fx = fixture();
        let file = write(&fx.models, "a.gguf", b"a");
        assert!(remove_files(std::slice::from_ref(&file), |path| fs::remove_file(path)).is_ok());
        assert!(!file.exists());
    }

    #[test]
    fn la_poda_se_detiene_en_models_dir_aunque_este_vacio() {
        let fx = fixture();
        let file = fx.models.join("org").join("repo").join("m.gguf");
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        prune_empty_dirs(&fx.models, &file);
        assert!(!fx.models.join("org").exists());
        assert!(fx.models.is_dir());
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
