//! Perfiles, ajustes y rutas (fases 4-5).
pub mod json_file;
pub mod profile;
pub mod profiles;
pub mod provider;
pub mod provider_store;
pub mod settings;

pub use profile::{
    FieldError, FlashAttn, GpuLayers, MIN_CTX_SIZE, ModelHints, ModelProfile, default_profile,
    validate,
};
pub use profiles::{ProfileStore, ProfilesFile};
pub use provider::ProviderSampling;
pub use settings::{Settings, SettingsError, SettingsStore, default_models_dir};
