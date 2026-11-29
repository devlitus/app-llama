mod error;
mod protocol;
mod registry;
mod sse;
mod types;

pub use error::ChatError;
pub use protocol::{ChatRequest, StreamItem, build_request, decode_data};
pub use registry::GenerationRegistry;
pub use sse::{SseDecoder, SseError, SseEvent};
pub use types::{ChatErrorKind, ChatEvent, ChatMessage, Role, Sampling};
