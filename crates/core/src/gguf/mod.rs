//! Lector de metadatos GGUF (fase 4).
pub mod error;
pub mod header;
pub mod metadata;
pub mod reader;
pub mod tensors;
#[cfg(test)]
pub mod test_support;

pub use error::GgufError;
pub use header::{GgufHeader, read_header};
pub use metadata::{MetaValue, read_metadata};
pub use reader::{ByteReader, Endian};
