//! Biblioteca local de modelos GGUF: índice de referencias y agrupación de shards.
mod delete;
mod entry;
mod error;
mod group;
mod import;
mod index;
mod origin_repo;
mod scan;
#[cfg(test)]
mod test_support;

pub use delete::delete_model;
pub use entry::{LibraryEntry, ModelStatus, Origin};
pub use error::LibraryError;
pub use group::{FileGroup, group_files};
pub use import::{
    ImportFs, ImportMode, ProgressStep, StdImportFs, import_copy, import_reference,
    resolve_import_set,
};
pub use index::{IndexStore, LibraryIndex};
pub use origin_repo::origin_repo;
pub use scan::{list_gguf_files, scan};
