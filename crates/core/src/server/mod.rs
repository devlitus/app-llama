//! Ciclo de vida de llama-server (fase 5).
pub mod args;
pub mod health;
pub mod state;

pub use args::{build_args, endpoint_url};
pub use health::{HealthProbe, HealthStatus, HttpHealthProbe, ProbeResult, parse_health};
pub use state::{ErrorKind, InvalidTransition, ServerEvent, ServerState, transition};
