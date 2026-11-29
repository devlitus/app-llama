//! Ciclo de vida de llama-server (fase 5).
pub mod args;
pub mod health;
pub mod logs;
pub mod port;
pub mod process;
pub mod state;
pub mod supervisor;
#[cfg(test)]
mod test_support;
#[cfg(windows)]
pub mod windows_job;

pub use args::{build_args, endpoint_url};
pub use health::{HealthProbe, HealthStatus, HttpHealthProbe, ProbeResult, parse_health};
pub use logs::{DEFAULT_CAPACITY, DEFAULT_MAX_LINE_BYTES, LogBuffer, LogLine, Stream};
pub use port::{PortChecker, TcpPortChecker, suggest_free_port};
pub use process::{ProcessSpawner, ServerProcess, SpawnError, TokioSpawner};
pub use state::{ErrorKind, InvalidTransition, ServerEvent, ServerState, transition};
pub use supervisor::{
    RunningServer, ServerDeps, ServerSink, ServerSupervisor, StartError, StopError,
};
