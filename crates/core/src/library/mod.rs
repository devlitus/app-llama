//! Biblioteca local de modelos GGUF: índice de referencias y agrupación de shards.
mod group;
mod index;

pub use group::{FileGroup, group_files};
pub use index::{IndexStore, LibraryIndex};
