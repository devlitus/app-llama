mod client;
mod error;
mod protocol;
mod registry;
mod sse;
#[cfg(test)]
mod test_support;
mod types;

pub use client::{StreamOutcome, build_http_client, stream_chat};
pub use error::ChatError;
pub use protocol::{ChatRequest, StreamItem, build_request, decode_data, validate_override};
pub use registry::GenerationRegistry;
pub use sse::{SseDecoder, SseError, SseEvent};
pub use tokio_util::sync::CancellationToken;
pub use types::{ChatErrorKind, ChatEvent, ChatMessage, Role, Sampling, SamplingOverride, Timings};
