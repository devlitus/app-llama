//! Ajustes del usuario (`settings.json`): por ahora, el directorio de modelos.
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use super::json_file;

const SETTINGS_FILE: &str = "settings.json";
const SCHEMA_VERSION: u32 = 1;
const DEFAULT_MODELS_DIR: &str = "models";
const WRITE_TEST_FILE: &str = ".app-llama-write-test";

#[derive(Debug, Error)]
pub enum SettingsError {
    #[error("no se pudo leer o guardar los ajustes")]
    Io(#[from] std::io::Error),
    #[error("directorio de modelos no válido: {0}")]
    InvalidModelsDir(&'static str),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Settings {
    pub schema: u32,
    pub models_dir: Option<PathBuf>,
    #[serde(default)]
    pub previous_models_dirs: Vec<PathBuf>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            schema: SCHEMA_VERSION,
            models_dir: None,
            previous_models_dirs: Vec::new(),
        }
    }
}

/// Directorio de modelos que ya usa la descarga (006) cuando no hay ajuste guardado.
pub fn default_models_dir(local_data_dir: &Path) -> PathBuf {
    local_data_dir.join(DEFAULT_MODELS_DIR)
}

/// No es seguro para escrituras concurrentes: el fichero temporal tiene nombre fijo.
pub struct SettingsStore {
    local_data_dir: PathBuf,
    settings: Settings,
}

impl SettingsStore {
    pub fn load(local_data_dir: impl Into<PathBuf>) -> Result<Self, SettingsError> {
        let local_data_dir = local_data_dir.into();
        let settings = json_file::load(&local_data_dir, SETTINGS_FILE, SCHEMA_VERSION)?;
        Ok(Self {
            local_data_dir,
            settings,
        })
    }

    pub fn models_dir(&self) -> PathBuf {
        match &self.settings.models_dir {
            Some(dir) => dir.clone(),
            None => default_models_dir(&self.local_data_dir),
        }
    }

    /// Carpetas que fueron la efectiva antes de un cambio; sirven para limpiar descargas antiguas.
    pub fn previous_models_dirs(&self) -> &[PathBuf] {
        &self.settings.previous_models_dirs
    }

    pub fn set_models_dir(&mut self, path: &Path) -> Result<(), SettingsError> {
        validate_models_dir(path)?;
        let updated = Settings {
            models_dir: Some(path.to_path_buf()),
            previous_models_dirs: self.previous_dirs_after_change(path),
            ..self.settings.clone()
        };
        json_file::save(&self.local_data_dir, SETTINGS_FILE, &updated)?;
        self.settings = updated;
        Ok(())
    }

    fn previous_dirs_after_change(&self, new_dir: &Path) -> Vec<PathBuf> {
        let mut previous: Vec<PathBuf> = self
            .settings
            .previous_models_dirs
            .iter()
            .filter(|dir| dir.as_path() != new_dir)
            .cloned()
            .collect();
        let old = self.models_dir();
        if old != new_dir && !previous.contains(&old) {
            previous.push(old);
        }
        previous
    }
}

fn validate_models_dir(path: &Path) -> Result<(), SettingsError> {
    if !path.is_absolute() {
        return Err(SettingsError::InvalidModelsDir("la ruta no es absoluta"));
    }
    match fs::metadata(path) {
        Ok(metadata) if metadata.is_dir() => {}
        Ok(_) => return Err(SettingsError::InvalidModelsDir("no es una carpeta")),
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Err(SettingsError::InvalidModelsDir("no existe"));
        }
        Err(error) => return Err(error.into()),
    }
    ensure_writable(path)
}

fn ensure_writable(dir: &Path) -> Result<(), SettingsError> {
    let probe = dir.join(WRITE_TEST_FILE);
    create_probe(&probe).map_err(|_| SettingsError::InvalidModelsDir("no se puede escribir"))?;
    fs::remove_file(&probe)?;
    Ok(())
}

/// Un cierre a medias puede dejar la prueba huérfana: se borra y se reintenta una sola vez para
/// que no bloquee la carpeta.
fn create_probe(probe: &Path) -> io::Result<()> {
    let create = || {
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(probe)
            .map(drop)
    };
    match create() {
        Err(error) if error.kind() == ErrorKind::AlreadyExists => {
            fs::remove_file(probe)?;
            create()
        }
        result => result,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::json_file::test_support::{
        assert_still_corrupt, corrupt_with_blocked_backup,
    };

    fn store_in(dir: &Path) -> SettingsStore {
        SettingsStore::load(dir).unwrap()
    }

    fn assert_invalid(result: Result<(), SettingsError>, expected: &str) {
        match result {
            Err(SettingsError::InvalidModelsDir(reason)) => assert_eq!(reason, expected),
            other => panic!("se esperaba InvalidModelsDir({expected:?}), llegó {other:?}"),
        }
    }

    #[test]
    fn ajustes_por_defecto_sin_fichero() {
        let base = tempfile::tempdir().unwrap();
        assert_eq!(
            store_in(base.path()).models_dir(),
            base.path().join("models")
        );
    }

    #[test]
    fn guardar_y_cargar_ajustes() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        store_in(base.path()).set_models_dir(&chosen).unwrap();
        assert_eq!(store_in(base.path()).models_dir(), chosen);
    }

    fn assert_apartado(content: &[u8]) {
        let base = tempfile::tempdir().unwrap();
        fs::write(base.path().join("settings.json"), content).unwrap();
        assert_eq!(
            store_in(base.path()).models_dir(),
            base.path().join("models")
        );
        let backup = fs::read(base.path().join("settings.json.bak")).unwrap();
        assert_eq!(backup, content);
    }

    #[test]
    fn ajustes_ilegibles_se_copian_a_bak() {
        assert_apartado(b"{");
    }

    #[test]
    fn bytes_no_utf8_se_copian_a_bak() {
        assert_apartado(&[0xFF, 0xFE, 0x00]);
    }

    #[test]
    fn schema_distinto_se_copia_a_bak() {
        assert_apartado(br#"{"schema": 99, "models_dir": null}"#);
    }

    #[test]
    fn json_sin_schema_se_copia_a_bak() {
        assert_apartado(br#"{"models_dir": null}"#);
    }

    #[test]
    fn error_de_lectura_no_es_valor_por_defecto() {
        let base = tempfile::tempdir().unwrap();
        fs::create_dir(base.path().join("settings.json")).unwrap();
        let result = SettingsStore::load(base.path());
        assert!(matches!(result, Err(SettingsError::Io(_))));
        assert!(!base.path().join("settings.json.bak").exists());
    }

    #[test]
    fn guardado_atomico_sin_temporal() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        store_in(base.path()).set_models_dir(&chosen).unwrap();
        assert!(base.path().join("settings.json").is_file());
        assert!(!base.path().join("settings.json.tmp").exists());
    }

    #[test]
    fn el_mismo_almacen_ve_el_valor_nuevo() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        let mut store = store_in(base.path());
        store.set_models_dir(&chosen).unwrap();
        assert_eq!(store.models_dir(), chosen);
    }

    #[test]
    fn guardado_crea_el_directorio_de_ajustes() {
        let base = tempfile::tempdir().unwrap();
        let data_dir = base.path().join("a").join("b");
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        store_in(&data_dir).set_models_dir(&chosen).unwrap();
        assert_eq!(store_in(&data_dir).models_dir(), chosen);
    }

    #[test]
    fn directorio_inexistente_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_in(base.path());
        let result = store.set_models_dir(&base.path().join("no-existe"));
        assert_invalid(result, "no existe");
        assert_eq!(store.models_dir(), base.path().join("models"));
        assert!(!base.path().join("settings.json").exists());
    }

    #[test]
    fn fichero_como_directorio_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        let file = base.path().join("f.txt");
        fs::write(&file, b"x").unwrap();
        let result = store_in(base.path()).set_models_dir(&file);
        assert_invalid(result, "no es una carpeta");
    }

    #[test]
    fn ruta_relativa_se_rechaza() {
        let base = tempfile::tempdir().unwrap();
        // "." existe y es una carpeta: solo la regla de ruta absoluta puede rechazarla.
        let result = store_in(base.path()).set_models_dir(Path::new("."));
        assert_invalid(result, "la ruta no es absoluta");
    }

    #[test]
    fn prueba_de_escritura_huerfana_no_bloquea_la_carpeta() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        let orphan = chosen.join(WRITE_TEST_FILE);
        fs::write(&orphan, b"huerfana").unwrap();
        let mut store = store_in(base.path());
        store.set_models_dir(&chosen).unwrap();
        assert!(!orphan.exists());
        assert_eq!(store.models_dir(), chosen);
    }

    #[test]
    fn prueba_de_escritura_que_es_carpeta_no_se_puede_escribir() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        // Un directorio no se borra con `remove_file`: el error de borrado se traduce a "no se puede escribir".
        let blocker = chosen.join(WRITE_TEST_FILE);
        fs::create_dir(&blocker).unwrap();
        let result = store_in(base.path()).set_models_dir(&chosen);
        assert_invalid(result, "no se puede escribir");
        assert!(blocker.is_dir());
        assert!(!base.path().join("settings.json").exists());
    }

    #[test]
    fn prueba_de_escritura_no_deja_rastro() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("x");
        fs::create_dir(&chosen).unwrap();
        store_in(base.path()).set_models_dir(&chosen).unwrap();
        assert_eq!(fs::read_dir(&chosen).unwrap().count(), 0);
    }

    fn make_dir(base: &Path, name: &str) -> PathBuf {
        let dir = base.join(name);
        fs::create_dir(&dir).unwrap();
        dir
    }

    #[test]
    fn cambiar_carpeta_registra_la_anterior() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let mut store = store_in(base.path());
        store.set_models_dir(&x).unwrap();
        let default = base.path().join("models");
        assert_eq!(store.models_dir(), x);
        assert_eq!(store.previous_models_dirs(), std::slice::from_ref(&default));
        let reloaded = store_in(base.path());
        assert_eq!(reloaded.models_dir(), x);
        assert_eq!(reloaded.previous_models_dirs(), [default]);
    }

    #[test]
    fn dos_cambios_registran_las_dos() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let y = make_dir(base.path(), "y");
        let mut store = store_in(base.path());
        store.set_models_dir(&x).unwrap();
        store.set_models_dir(&y).unwrap();
        assert_eq!(
            store.previous_models_dirs(),
            [base.path().join("models"), x]
        );
    }

    #[test]
    fn volver_a_una_anterior_la_quita_de_anteriores() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let m = make_dir(base.path(), "models");
        let mut store = store_in(base.path());
        store.set_models_dir(&x).unwrap();
        store.set_models_dir(&m).unwrap();
        assert_eq!(store.models_dir(), m);
        assert_eq!(store.previous_models_dirs(), [x]);
    }

    #[test]
    fn misma_carpeta_no_se_registra() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let mut store = store_in(base.path());
        store.set_models_dir(&x).unwrap();
        store.set_models_dir(&x).unwrap();
        assert_eq!(store.previous_models_dirs(), [base.path().join("models")]);
    }

    #[test]
    fn anterior_repetida_no_se_duplica() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let y = make_dir(base.path(), "y");
        let mut store = store_in(base.path());
        for dir in [&x, &y, &x, &y] {
            store.set_models_dir(dir).unwrap();
        }
        assert_eq!(
            store.previous_models_dirs(),
            [base.path().join("models"), x]
        );
    }

    #[test]
    fn anteriores_editadas_a_mano_no_se_duplican() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let y = make_dir(base.path(), "y");
        let m = base.path().join("models");
        let content = serde_json::json!({
            "schema": 1,
            "models_dir": x,
            "previous_models_dirs": [m, x],
        });
        fs::write(base.path().join("settings.json"), content.to_string()).unwrap();
        let mut store = store_in(base.path());
        store.set_models_dir(&y).unwrap();
        assert_eq!(store.previous_models_dirs(), [m, x]);
    }

    #[test]
    fn cambio_rechazado_no_registra() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_in(base.path());
        let result = store.set_models_dir(&base.path().join("no-existe"));
        assert_invalid(result, "no existe");
        assert!(store.previous_models_dirs().is_empty());
        assert!(!base.path().join("settings.json").exists());
    }

    #[test]
    fn ajustes_antiguos_sin_anteriores() {
        let base = tempfile::tempdir().unwrap();
        let x = make_dir(base.path(), "x");
        let content = serde_json::json!({ "schema": 1, "models_dir": x });
        fs::write(base.path().join("settings.json"), content.to_string()).unwrap();
        let store = store_in(base.path());
        assert_eq!(store.models_dir(), x);
        assert!(store.previous_models_dirs().is_empty());
        assert!(!base.path().join("settings.json.bak").exists());
    }

    #[test]
    fn rutas_con_espacios_y_no_ascii() {
        let base = tempfile::tempdir().unwrap();
        let chosen = base.path().join("Modelos ñ");
        fs::create_dir(&chosen).unwrap();
        store_in(base.path()).set_models_dir(&chosen).unwrap();
        assert_eq!(store_in(base.path()).models_dir(), chosen);
    }

    #[test]
    fn settings_bak_fallido_es_error() {
        let base = tempfile::tempdir().unwrap();
        corrupt_with_blocked_backup(base.path(), "settings.json");
        let result = SettingsStore::load(base.path());
        assert!(matches!(result, Err(SettingsError::Io(_))));
        assert_still_corrupt(base.path(), "settings.json");
    }
}
