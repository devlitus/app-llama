//! Almacén de perfiles por modelo (`profiles.json`).
use std::collections::BTreeMap;
use std::io;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::json_file;
use super::profile::{ModelHints, ModelProfile, default_profile};

const PROFILES_FILE: &str = "profiles.json";
const SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ProfilesFile {
    pub schema: u32,
    pub profiles: BTreeMap<String, ModelProfile>,
}

impl Default for ProfilesFile {
    fn default() -> Self {
        Self {
            schema: SCHEMA_VERSION,
            profiles: BTreeMap::new(),
        }
    }
}

/// No es seguro para escrituras concurrentes: el fichero temporal tiene nombre fijo.
pub struct ProfileStore {
    local_data_dir: PathBuf,
    file: ProfilesFile,
}

impl ProfileStore {
    pub fn load(local_data_dir: impl Into<PathBuf>) -> io::Result<Self> {
        let local_data_dir = local_data_dir.into();
        let file = json_file::load(&local_data_dir, PROFILES_FILE, SCHEMA_VERSION)?;
        Ok(Self {
            local_data_dir,
            file,
        })
    }

    pub fn get(&self, model_id: &str) -> Option<ModelProfile> {
        self.file.profiles.get(model_id).cloned()
    }

    pub fn save(&mut self, model_id: &str, profile: ModelProfile) -> io::Result<()> {
        let mut updated = self.file.clone();
        updated.profiles.insert(model_id.to_string(), profile);
        self.persist(updated)
    }

    pub fn remove(&mut self, model_id: &str) -> io::Result<()> {
        let mut updated = self.file.clone();
        updated.profiles.remove(model_id);
        self.persist(updated)
    }

    /// El perfil guardado o, si no hay, el que corresponde a los metadatos del modelo.
    pub fn profile_for(&self, model_id: &str, hints: &ModelHints) -> ModelProfile {
        self.get(model_id).unwrap_or_else(|| default_profile(hints))
    }

    fn persist(&mut self, updated: ProfilesFile) -> io::Result<()> {
        json_file::save(&self.local_data_dir, PROFILES_FILE, &updated)?;
        self.file = updated;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use super::*;
    use crate::config::json_file::test_support::{
        assert_still_corrupt, corrupt_with_blocked_backup,
    };
    use crate::config::profile::GpuLayers;

    fn store_in(dir: &Path) -> ProfileStore {
        ProfileStore::load(dir).unwrap()
    }

    fn custom_profile(ctx_size: u32) -> ModelProfile {
        ModelProfile {
            ctx_size,
            n_gpu_layers: GpuLayers::Exact(20),
            ..ModelProfile::default()
        }
    }

    #[test]
    fn abrir_sin_fichero_da_almacen_vacio() {
        let base = tempfile::tempdir().unwrap();
        assert_eq!(store_in(base.path()).get("a"), None);
    }

    #[test]
    fn guardar_y_reabrir_conserva_el_perfil() {
        let base = tempfile::tempdir().unwrap();
        let profile = custom_profile(2048);
        store_in(base.path()).save("a", profile.clone()).unwrap();
        assert_eq!(store_in(base.path()).get("a"), Some(profile));
    }

    #[test]
    fn perfiles_independientes_por_modelo() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_in(base.path());
        store.save("a", custom_profile(2048)).unwrap();
        assert_eq!(store.get("b"), None);
    }

    #[test]
    fn guardar_sobrescribe() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_in(base.path());
        store.save("a", custom_profile(1024)).unwrap();
        store.save("a", custom_profile(2048)).unwrap();
        assert_eq!(store.get("a"), Some(custom_profile(2048)));
        assert_eq!(store_in(base.path()).get("a"), Some(custom_profile(2048)));
    }

    #[test]
    fn eliminar_vuelve_al_defecto() {
        let base = tempfile::tempdir().unwrap();
        let hints = ModelHints {
            context_length: Some(2048),
            ..ModelHints::default()
        };
        let mut store = store_in(base.path());
        store.save("a", custom_profile(512)).unwrap();
        store.remove("a").unwrap();
        assert_eq!(store.profile_for("a", &hints), default_profile(&hints));
        assert_eq!(
            store_in(base.path()).profile_for("a", &hints),
            default_profile(&hints)
        );
    }

    #[test]
    fn profile_for_prefiere_el_guardado() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_in(base.path());
        store.save("a", custom_profile(512)).unwrap();
        assert_eq!(
            store.profile_for("a", &ModelHints::default()),
            custom_profile(512)
        );
    }

    #[test]
    fn fichero_sin_perfiles_es_almacen_vacio() {
        let base = tempfile::tempdir().unwrap();
        fs::write(base.path().join("profiles.json"), br#"{"schema":1}"#).unwrap();
        assert_eq!(store_in(base.path()).get("a"), None);
        assert!(!base.path().join("profiles.json.bak").exists());
    }

    #[test]
    fn fichero_corrupto_se_copia_a_bak() {
        let base = tempfile::tempdir().unwrap();
        fs::write(base.path().join("profiles.json"), b"{no json").unwrap();
        assert_eq!(store_in(base.path()).get("a"), None);
        let backup = fs::read(base.path().join("profiles.json.bak")).unwrap();
        assert_eq!(backup, b"{no json");
    }

    #[test]
    fn schema_desconocido_se_copia_a_bak() {
        let base = tempfile::tempdir().unwrap();
        fs::write(
            base.path().join("profiles.json"),
            br#"{"schema": 99, "profiles": {}}"#,
        )
        .unwrap();
        assert_eq!(store_in(base.path()).get("a"), None);
        assert!(base.path().join("profiles.json.bak").exists());
    }

    #[test]
    fn error_de_lectura_no_es_almacen_vacio() {
        let base = tempfile::tempdir().unwrap();
        fs::create_dir(base.path().join("profiles.json")).unwrap();
        assert!(ProfileStore::load(base.path()).is_err());
        assert!(!base.path().join("profiles.json.bak").exists());
    }

    #[test]
    fn campo_ausente_toma_defecto() {
        let base = tempfile::tempdir().unwrap();
        fs::write(
            base.path().join("profiles.json"),
            br#"{"schema": 1, "profiles": {"a": {"ctx_size": 512}}}"#,
        )
        .unwrap();
        let profile = store_in(base.path()).get("a").unwrap();
        assert_eq!(profile.ctx_size, 512);
        assert_eq!(profile.top_p, 0.95);
    }

    #[test]
    fn profiles_json_antiguo_se_carga() {
        let base = tempfile::tempdir().unwrap();
        fs::write(
            base.path().join("profiles.json"),
            br#"{"schema": 1, "profiles": {"a": {"ctx_size": 512, "temperature": 0.3, "top_p": 0.9}}}"#,
        )
        .unwrap();
        let profile = store_in(base.path()).get("a").unwrap();
        assert_eq!(profile.temperature, 0.3);
        assert_eq!(profile.top_k, 40);
        assert_eq!(profile.min_p, 0.05);
        assert_eq!(profile.repeat_penalty, 1.0);
    }

    #[test]
    fn crea_directorio_de_datos() {
        let base = tempfile::tempdir().unwrap();
        let data_dir = base.path().join("x").join("y");
        store_in(&data_dir).save("a", custom_profile(2048)).unwrap();
        assert!(data_dir.join("profiles.json").is_file());
    }

    #[test]
    fn no_deja_temporales() {
        let base = tempfile::tempdir().unwrap();
        store_in(base.path())
            .save("a", custom_profile(2048))
            .unwrap();
        assert!(!base.path().join("profiles.json.tmp").exists());
    }

    #[test]
    fn fallo_al_guardar_no_cambia_la_memoria() {
        let base = tempfile::tempdir().unwrap();
        let mut store = store_in(base.path());
        store.save("a", custom_profile(1024)).unwrap();
        fs::create_dir(base.path().join("profiles.json.tmp")).unwrap();
        assert!(store.save("a", custom_profile(2048)).is_err());
        assert!(store.remove("a").is_err());
        assert_eq!(store.get("a"), Some(custom_profile(1024)));
    }

    #[test]
    fn id_ruta_absoluta_ida_y_vuelta() {
        let base = tempfile::tempdir().unwrap();
        let model_id = base
            .path()
            .join("Modelos ñ")
            .join("org")
            .join("m-00001-of-00002.gguf")
            .to_string_lossy()
            .into_owned();
        let profile = custom_profile(2048);
        store_in(base.path())
            .save(&model_id, profile.clone())
            .unwrap();
        assert_eq!(store_in(base.path()).get(&model_id), Some(profile));
    }

    #[test]
    fn profiles_bak_fallido_es_error() {
        let base = tempfile::tempdir().unwrap();
        corrupt_with_blocked_backup(base.path(), "profiles.json");
        assert!(ProfileStore::load(base.path()).is_err());
        assert_still_corrupt(base.path(), "profiles.json");
    }
}
