//! Lector de metadatos GGUF (fase 4).
pub mod error;
pub mod file_type;
pub mod ggml_type;
pub mod header;
pub mod metadata;
pub mod reader;
pub mod summary;
pub mod tensors;
#[cfg(test)]
pub mod test_support;

pub use error::GgufError;
pub use file_type::file_type_label;
pub use header::{GgufHeader, read_header};
pub use metadata::{MetaValue, read_metadata};
pub use reader::{ByteReader, Endian};
pub use summary::{GgufSummary, SplitMeta, read_summary, read_summary_from};
