//! Lector de metadatos GGUF (fase 4).
pub mod error;
pub mod reader;
#[cfg(test)]
pub mod test_support;

pub use error::GgufError;
pub use reader::{ByteReader, Endian};
