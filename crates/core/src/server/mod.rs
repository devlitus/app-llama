//! Ciclo de vida de llama-server (fase 5).
pub mod args;
pub mod health;
pub mod logs;
pub mod state;

pub use args::{build_args, endpoint_url};
pub use health::{HealthProbe, HealthStatus, HttpHealthProbe, ProbeResult, parse_health};
pub use logs::{DEFAULT_CAPACITY, DEFAULT_MAX_LINE_BYTES, LogBuffer, LogLine, Stream};
pub use state::{ErrorKind, InvalidTransition, ServerEvent, ServerState, transition};
