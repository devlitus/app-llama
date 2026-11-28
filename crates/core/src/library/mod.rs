//! Biblioteca local de modelos GGUF: índice de referencias y agrupación de shards.
mod entry;
mod group;
mod index;
mod scan;

pub use entry::{LibraryEntry, ModelStatus, Origin};
pub use group::{FileGroup, group_files};
pub use index::{IndexStore, LibraryIndex};
pub use scan::{list_gguf_files, scan};
