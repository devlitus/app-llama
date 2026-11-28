//! Biblioteca local de modelos GGUF: índice de referencias y agrupación de shards.
mod delete;
mod entry;
mod error;
mod group;
mod index;
mod scan;

pub use delete::delete_model;
pub use entry::{LibraryEntry, ModelStatus, Origin};
pub use error::LibraryError;
pub use group::{FileGroup, group_files};
pub use index::{IndexStore, LibraryIndex};
pub use scan::{list_gguf_files, scan};
