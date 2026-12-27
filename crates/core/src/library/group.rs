//! Agrupación de ficheros GGUF en modelos (un fichero o los shards de un split).
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use crate::hf::quant::{parse_valid_split_suffix, strip_gguf_extension};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileGroup {
    /// Shards ordenados por índice (o el único fichero).
    pub files: Vec<PathBuf>,
    /// Índices (desde 1) de los shards que no están.
    pub missing: Vec<u32>,
}

/// Shards de un mismo modelo: mismo directorio, mismo prefijo y mismo total.
#[derive(PartialEq, Eq, PartialOrd, Ord)]
struct ShardKey {
    dir: PathBuf,
    prefix: String,
    total: u32,
}

struct Shard {
    key: ShardKey,
    index: u32,
}

pub fn group_files(paths: &[PathBuf]) -> Vec<FileGroup> {
    let mut splits: BTreeMap<ShardKey, Vec<(u32, PathBuf)>> = BTreeMap::new();
    let mut groups = Vec::new();
    for path in paths {
        match parse_shard(path) {
            Some(shard) => splits
                .entry(shard.key)
                .or_default()
                .push((shard.index, path.clone())),
            None => groups.push(single_file(path)),
        }
    }
    for (key, shards) in splits {
        let (model, repeated) = split_group(key.total, shards);
        groups.push(model);
        groups.extend(repeated);
    }
    groups.sort_by(|a, b| a.files[0].cmp(&b.files[0]));
    groups
}

/// El grupo en el que cae `reference` junto a los `candidates` de su mismo modelo.
/// `reference` cuenta aunque no esté entre ellos: si su carpeta no se pudo listar,
/// un shard sale como grupo incompleto y no como fichero único.
pub(crate) fn group_of(reference: &Path, candidates: &[PathBuf]) -> FileGroup {
    let Some(shard) = parse_shard(reference) else {
        return single_file(reference);
    };
    let mut shards: Vec<(u32, PathBuf)> = candidates
        .iter()
        .filter(|path| path.as_path() != reference)
        .filter_map(|path| {
            let sibling = parse_shard(path).filter(|sibling| sibling.key == shard.key)?;
            Some((sibling.index, path.clone()))
        })
        .collect();
    shards.push((shard.index, reference.to_path_buf()));
    let (model, repeated) = split_group(shard.key.total, shards);
    repeated
        .into_iter()
        .find(|group| group.files.iter().any(|file| file == reference))
        .unwrap_or(model)
}

fn single_file(path: &Path) -> FileGroup {
    FileGroup {
        files: vec![path.to_path_buf()],
        missing: Vec::new(),
    }
}

fn parse_shard(path: &Path) -> Option<Shard> {
    let file_name = path.file_name()?.to_str()?;
    let stem = strip_gguf_extension(file_name)?;
    let split = parse_valid_split_suffix(stem)?;
    Some(Shard {
        key: ShardKey {
            dir: path.parent()?.to_path_buf(),
            prefix: stem[..split.prefix_len].to_owned(),
            total: split.total,
        },
        index: split.index,
    })
}

/// El modelo, con el primer fichero de cada índice, y un grupo aparte por cada
/// fichero que repite índice: así se ve y se puede borrar, pero no se suma al modelo.
fn split_group(total: u32, mut shards: Vec<(u32, PathBuf)>) -> (FileGroup, Vec<FileGroup>) {
    shards.sort();
    let mut present = BTreeSet::new();
    let mut files = Vec::new();
    let mut repeated = Vec::new();
    for (index, path) in shards {
        if present.insert(index) {
            files.push(path);
        } else {
            repeated.push(FileGroup {
                files: vec![path],
                missing: missing_indices(total, &BTreeSet::from([index])),
            });
        }
    }
    let model = FileGroup {
        files,
        missing: missing_indices(total, &present),
    };
    (model, repeated)
}

fn missing_indices(total: u32, present: &BTreeSet<u32>) -> Vec<u32> {
    (1..=total)
        .filter(|index| !present.contains(index))
        .collect()
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    fn paths(dir: &Path, names: &[&str]) -> Vec<PathBuf> {
        names.iter().map(|name| dir.join(name)).collect()
    }

    #[test]
    fn agrupa_tres_shards_desordenados() {
        let dir = Path::new("models").join("org");
        let input = paths(
            &dir,
            &[
                "m-00003-of-00003.gguf",
                "m-00001-of-00003.gguf",
                "m-00002-of-00003.gguf",
            ],
        );
        assert_eq!(
            group_files(&input),
            vec![FileGroup {
                files: paths(
                    &dir,
                    &[
                        "m-00001-of-00003.gguf",
                        "m-00002-of-00003.gguf",
                        "m-00003-of-00003.gguf",
                    ],
                ),
                missing: vec![],
            }]
        );
    }

    #[test]
    fn detecta_shard_que_falta() {
        let groups = group_files(&paths(
            Path::new("d"),
            &["m-00001-of-00003.gguf", "m-00003-of-00003.gguf"],
        ));
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].missing, vec![2]);
        assert_eq!(groups[0].files.len(), 2);
    }

    #[test]
    fn detecta_varios_shards_que_faltan() {
        let groups = group_files(&paths(Path::new("d"), &["m-00002-of-00004.gguf"]));
        assert_eq!(groups[0].missing, vec![1, 3, 4]);
    }

    #[test]
    fn extension_en_mayusculas() {
        let groups = group_files(&paths(
            Path::new("d"),
            &["m-00001-of-00002.GGUF", "m-00002-of-00002.gguf"],
        ));
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].files.len(), 2);
        assert!(groups[0].missing.is_empty());
    }

    #[test]
    fn misma_base_en_distinto_directorio() {
        let mut input = paths(Path::new("a"), &["m-00001-of-00001.gguf"]);
        input.extend(paths(Path::new("b"), &["m-00001-of-00001.gguf"]));
        assert_eq!(group_files(&input).len(), 2);
    }

    #[test]
    fn misma_base_distinto_total() {
        let groups = group_files(&paths(
            Path::new("d"),
            &["m-00001-of-00002.gguf", "m-00001-of-00003.gguf"],
        ));
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].missing, vec![2]);
        assert_eq!(groups[1].missing, vec![2, 3]);
    }

    #[test]
    fn distinta_base_mismo_total() {
        let groups = group_files(&paths(
            Path::new("d"),
            &["a-00001-of-00002.gguf", "b-00002-of-00002.gguf"],
        ));
        assert_eq!(groups.len(), 2);
    }

    #[test]
    fn nombres_que_no_son_shard_van_solos() {
        let input = paths(
            Path::new("d"),
            &[
                "m.gguf",
                "m-00000-of-00002.gguf",
                "m-00003-of-00002.gguf",
                "-00001-of-00002.gguf",
            ],
        );
        let groups = group_files(&input);
        assert_eq!(groups.len(), 4);
        assert!(
            groups
                .iter()
                .all(|group| group.files.len() == 1 && group.missing.is_empty())
        );
    }

    #[test]
    fn salida_ordenada_por_ruta_del_primer_fichero() {
        let input = paths(
            Path::new("d"),
            &[
                "z.gguf",
                "m-00002-of-00002.gguf",
                "a.gguf",
                "m-00001-of-00002.gguf",
            ],
        );
        let firsts: Vec<_> = group_files(&input)
            .into_iter()
            .map(|group| group.files[0].clone())
            .collect();
        assert_eq!(
            firsts,
            paths(
                Path::new("d"),
                &["a.gguf", "m-00001-of-00002.gguf", "z.gguf"]
            )
        );
    }

    #[test]
    fn entrada_vacia_no_da_grupos() {
        assert!(group_files(&[]).is_empty());
    }

    #[test]
    fn rutas_con_path_no_strings() {
        let dir = Path::new("models").join("org").join("repo");
        let groups = group_files(&paths(
            &dir,
            &["m-00002-of-00002.gguf", "m-00001-of-00002.gguf"],
        ));
        assert_eq!(groups[0].files[0], dir.join("m-00001-of-00002.gguf"));
        assert_eq!(groups[0].files[1], dir.join("m-00002-of-00002.gguf"));
    }

    #[test]
    fn shard_repetido_sale_como_grupo_propio() {
        let dir = Path::new("d");
        let input = paths(
            dir,
            &[
                "m-00001-of-00002.gguf",
                "m-00001-of-00002.GGUF",
                "m-00002-of-00002.gguf",
            ],
        );
        assert_eq!(
            group_files(&input),
            vec![
                FileGroup {
                    files: paths(dir, &["m-00001-of-00002.GGUF", "m-00002-of-00002.gguf"]),
                    missing: vec![],
                },
                FileGroup {
                    files: paths(dir, &["m-00001-of-00002.gguf"]),
                    missing: vec![2],
                },
            ]
        );
    }

    #[test]
    fn grupo_de_un_fichero_suelto() {
        let dir = Path::new("d");
        let candidates = paths(dir, &["m.gguf", "otro.gguf"]);
        assert_eq!(
            group_of(&dir.join("m.gguf"), &candidates),
            FileGroup {
                files: paths(dir, &["m.gguf"]),
                missing: vec![],
            }
        );
    }

    #[test]
    fn grupo_de_un_shard_con_sus_hermanos() {
        let dir = Path::new("d");
        let candidates = paths(dir, &["m-00001-of-00002.gguf", "a.gguf"]);
        assert_eq!(
            group_of(&dir.join("m-00002-of-00002.gguf"), &candidates),
            FileGroup {
                files: paths(dir, &["m-00001-of-00002.gguf", "m-00002-of-00002.gguf"]),
                missing: vec![],
            }
        );
    }

    #[test]
    fn grupo_de_un_shard_no_listado() {
        let dir = Path::new("d");
        assert_eq!(
            group_of(&dir.join("m-00002-of-00003.gguf"), &[]),
            FileGroup {
                files: paths(dir, &["m-00002-of-00003.gguf"]),
                missing: vec![1, 3],
            }
        );
    }

    #[test]
    fn grupo_de_un_shard_repetido_es_el_suyo() {
        let dir = Path::new("d");
        let candidates = paths(dir, &["m-00001-of-00002.GGUF", "m-00002-of-00002.gguf"]);
        assert_eq!(
            group_of(&dir.join("m-00001-of-00002.gguf"), &candidates),
            FileGroup {
                files: paths(dir, &["m-00001-of-00002.gguf"]),
                missing: vec![2],
            }
        );
    }
}
