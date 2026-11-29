//! Ciclo de vida de llama-server (fase 5).
pub mod args;
pub mod health;
pub mod logs;
pub mod port;
pub mod state;

pub use args::{build_args, endpoint_url};
pub use health::{HealthProbe, HealthStatus, HttpHealthProbe, ProbeResult, parse_health};
pub use logs::{DEFAULT_CAPACITY, DEFAULT_MAX_LINE_BYTES, LogBuffer, LogLine, Stream};
pub use port::{PortChecker, TcpPortChecker, suggest_free_port};
pub use state::{ErrorKind, InvalidTransition, ServerEvent, ServerState, transition};
