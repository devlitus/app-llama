//! Pares clave-valor de los metadatos GGUF.

use std::collections::BTreeMap;
use std::io::{Read, Seek};

use super::error::GgufError;
use super::reader::ByteReader;

#[derive(Debug, Clone, PartialEq)]
pub enum MetaValue {
    U8(u8),
    I8(i8),
    U16(u16),
    I16(i16),
    U32(u32),
    I32(i32),
    U64(u64),
    I64(i64),
    F32(f32),
    F64(f64),
    Bool(bool),
    String(String),
}

impl MetaValue {
    /// Cualquier entero no negativo; el resto de valores no son un `u64`.
    pub fn as_u64(&self) -> Option<u64> {
        match *self {
            Self::U8(v) => Some(v.into()),
            Self::U16(v) => Some(v.into()),
            Self::U32(v) => Some(v.into()),
            Self::U64(v) => Some(v),
            Self::I8(v) => u64::try_from(v).ok(),
            Self::I16(v) => u64::try_from(v).ok(),
            Self::I32(v) => u64::try_from(v).ok(),
            Self::I64(v) => u64::try_from(v).ok(),
            Self::F32(_) | Self::F64(_) | Self::Bool(_) | Self::String(_) => None,
        }
    }
}

const MAX_KEY_BYTES: u64 = 65_535;
const MAX_STRING_BYTES: u64 = 16 * 1024 * 1024;
const MAX_ARRAY_DEPTH: u32 = 4;

mod tag {
    pub const U8: u32 = 0;
    pub const I8: u32 = 1;
    pub const U16: u32 = 2;
    pub const I16: u32 = 3;
    pub const U32: u32 = 4;
    pub const I32: u32 = 5;
    pub const F32: u32 = 6;
    pub const BOOL: u32 = 7;
    pub const STRING: u32 = 8;
    pub const ARRAY: u32 = 9;
    pub const U64: u32 = 10;
    pub const I64: u32 = 11;
    pub const F64: u32 = 12;
}

/// Lee `count` pares y conserva solo los de claves pedidas; el resto (y los
/// arrays, siempre) se saltan validando su estructura sin reservar memoria.
pub fn read_metadata<R: Read + Seek>(
    reader: &mut ByteReader<R>,
    count: u64,
    is_wanted: impl Fn(&str) -> bool,
) -> Result<BTreeMap<String, MetaValue>, GgufError> {
    let mut values = BTreeMap::new();
    for _ in 0..count {
        let key = reader.read_string(MAX_KEY_BYTES)?;
        let value_tag = reader.read_u32()?;
        if is_wanted(&key) && value_tag != tag::ARRAY {
            values.insert(key, read_value(reader, value_tag)?);
        } else {
            skip_value(reader, value_tag, 1)?;
        }
    }
    Ok(values)
}

fn read_value<R: Read + Seek>(
    reader: &mut ByteReader<R>,
    value_tag: u32,
) -> Result<MetaValue, GgufError> {
    Ok(match value_tag {
        tag::U8 => MetaValue::U8(reader.read_u8()?),
        tag::I8 => MetaValue::I8(reader.read_i8()?),
        tag::U16 => MetaValue::U16(reader.read_u16()?),
        tag::I16 => MetaValue::I16(reader.read_i16()?),
        tag::U32 => MetaValue::U32(reader.read_u32()?),
        tag::I32 => MetaValue::I32(reader.read_i32()?),
        tag::F32 => MetaValue::F32(reader.read_f32()?),
        tag::BOOL => MetaValue::Bool(reader.read_bool()?),
        tag::STRING => MetaValue::String(reader.read_string(MAX_STRING_BYTES)?),
        tag::U64 => MetaValue::U64(reader.read_u64()?),
        tag::I64 => MetaValue::I64(reader.read_i64()?),
        tag::F64 => MetaValue::F64(reader.read_f64()?),
        other => return Err(unknown_type(other)),
    })
}

/// `depth` es el nivel de anidamiento de arrays en el que se encuentra el valor.
fn skip_value<R: Read + Seek>(
    reader: &mut ByteReader<R>,
    value_tag: u32,
    depth: u32,
) -> Result<(), GgufError> {
    match value_tag {
        tag::STRING => skip_string(reader),
        tag::ARRAY => skip_array(reader, depth),
        other => reader.skip(scalar_size(other)?),
    }
}

fn skip_array<R: Read + Seek>(reader: &mut ByteReader<R>, depth: u32) -> Result<(), GgufError> {
    if depth > MAX_ARRAY_DEPTH {
        return Err(GgufError::Corrupt("arrays anidados en exceso".to_string()));
    }
    let element_tag = reader.read_u32()?;
    let length = reader.read_u64()?;
    match element_tag {
        tag::STRING => (0..length).try_for_each(|_| skip_string(reader)),
        tag::ARRAY => (0..length).try_for_each(|_| skip_array(reader, depth + 1)),
        other => {
            let size = scalar_size(other)?;
            let total = length
                .checked_mul(size)
                .ok_or_else(|| GgufError::Corrupt("array demasiado grande".to_string()))?;
            reader.skip(total)
        }
    }
}

fn skip_string<R: Read + Seek>(reader: &mut ByteReader<R>) -> Result<(), GgufError> {
    let length = reader.read_u64()?;
    reader.skip(length)
}

fn scalar_size(value_tag: u32) -> Result<u64, GgufError> {
    match value_tag {
        tag::U8 | tag::I8 | tag::BOOL => Ok(1),
        tag::U16 | tag::I16 => Ok(2),
        tag::U32 | tag::I32 | tag::F32 => Ok(4),
        tag::U64 | tag::I64 | tag::F64 => Ok(8),
        other => Err(unknown_type(other)),
    }
}

fn unknown_type(value_tag: u32) -> GgufError {
    GgufError::Corrupt(format!("tipo de valor desconocido: {value_tag}"))
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::gguf::header::read_header;
    use crate::gguf::reader::Endian;
    use crate::gguf::tensors::count_parameters;
    use crate::gguf::test_support::{GgufBuilder, TestValue};

    type Parsed = Result<BTreeMap<String, MetaValue>, GgufError>;

    fn parse_with(bytes: Vec<u8>, is_wanted: impl Fn(&str) -> bool) -> Parsed {
        let mut reader = ByteReader::new(Cursor::new(bytes), Endian::Little)?;
        let header = read_header(&mut reader)?;
        read_metadata(&mut reader, header.kv_count, is_wanted)
    }

    fn parse(bytes: Vec<u8>) -> Parsed {
        parse_with(bytes, |_| true)
    }

    fn all_scalars(builder: GgufBuilder) -> GgufBuilder {
        builder
            .kv("u8", TestValue::U8(200))
            .kv("i8", TestValue::I8(-5))
            .kv("u16", TestValue::U16(65_000))
            .kv("i16", TestValue::I16(-300))
            .kv("u32", TestValue::U32(4_000_000_000))
            .kv("i32", TestValue::I32(-70_000))
            .kv("f32", TestValue::F32(1.5))
            .kv("bool", TestValue::Bool(true))
            .kv("str", TestValue::Str("hola".to_string()))
            .kv("u64", TestValue::U64(u64::MAX))
            .kv("i64", TestValue::I64(i64::MIN))
            .kv("f64", TestValue::F64(-2.25))
    }

    fn assert_scalars(map: &BTreeMap<String, MetaValue>) {
        let expected = [
            ("u8", MetaValue::U8(200)),
            ("i8", MetaValue::I8(-5)),
            ("u16", MetaValue::U16(65_000)),
            ("i16", MetaValue::I16(-300)),
            ("u32", MetaValue::U32(4_000_000_000)),
            ("i32", MetaValue::I32(-70_000)),
            ("f32", MetaValue::F32(1.5)),
            ("bool", MetaValue::Bool(true)),
            ("str", MetaValue::String("hola".to_string())),
            ("u64", MetaValue::U64(u64::MAX)),
            ("i64", MetaValue::I64(i64::MIN)),
            ("f64", MetaValue::F64(-2.25)),
        ];
        assert_eq!(map.len(), expected.len());
        for (key, value) in expected {
            assert_eq!(map.get(key), Some(&value), "clave {key}");
        }
    }

    fn tokens(count: usize) -> TestValue {
        let items = (0..count)
            .map(|i| TestValue::Str(format!("tok{i}")))
            .collect();
        TestValue::Array(8, items)
    }

    /// Array de `u32` envuelto en `depth - 1` arrays más.
    fn nested(depth: usize) -> TestValue {
        (1..depth).fold(TestValue::Array(4, vec![TestValue::U32(1)]), |inner, _| {
            TestValue::Array(9, vec![inner])
        })
    }

    #[test]
    fn lee_los_12_tipos_escalares() {
        let map = parse(all_scalars(GgufBuilder::v3()).build()).unwrap();
        assert_scalars(&map);
    }

    #[test]
    fn lee_los_12_tipos_escalares_big_endian() {
        let map = parse(all_scalars(GgufBuilder::v3().big_endian()).build()).unwrap();
        assert_scalars(&map);
    }

    #[test]
    fn solo_devuelve_las_claves_pedidas() {
        let bytes = all_scalars(GgufBuilder::v3()).build();
        let map = parse_with(bytes, |key| key == "u16").unwrap();
        assert_eq!(map.len(), 1);
        assert_eq!(map.get("u16"), Some(&MetaValue::U16(65_000)));
    }

    #[test]
    fn salta_array_de_strings_no_pedido() {
        let bytes = GgufBuilder::v3()
            .kv("tokenizer.ggml.tokens", tokens(1000))
            .kv("general.architecture", TestValue::Str("llama".to_string()))
            .build();
        let map = parse_with(bytes, |key| key == "general.architecture").unwrap();
        assert_eq!(map.len(), 1);
        assert_eq!(
            map.get("general.architecture"),
            Some(&MetaValue::String("llama".to_string()))
        );
    }

    #[test]
    fn salta_string_no_pedida() {
        let bytes = GgufBuilder::v3()
            .kv("a", TestValue::Str("larga".to_string()))
            .kv("b", TestValue::U8(1))
            .build();
        let map = parse_with(bytes, |key| key == "b").unwrap();
        assert_eq!(map.get("b"), Some(&MetaValue::U8(1)));
    }

    #[test]
    fn un_array_pedido_se_salta() {
        let bytes = GgufBuilder::v3().kv("a", tokens(3)).build();
        assert!(parse(bytes).unwrap().is_empty());
    }

    #[test]
    fn salta_array_anidado() {
        let bytes = GgufBuilder::v3()
            .kv("a", nested(2))
            .kv("b", TestValue::U8(7))
            .build();
        let map = parse(bytes).unwrap();
        assert_eq!(map.get("b"), Some(&MetaValue::U8(7)));
    }

    #[test]
    fn anidamiento_de_cuatro_niveles_es_valido() {
        let bytes = GgufBuilder::v3().kv("a", nested(4)).build();
        assert!(parse(bytes).is_ok());
    }

    #[test]
    fn anidamiento_excesivo_es_corrupt() {
        let bytes = GgufBuilder::v3().kv("a", nested(5)).build();
        assert!(matches!(parse(bytes), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn tipo_de_valor_desconocido_es_corrupt() {
        let bytes = GgufBuilder::v3().kv("a", TestValue::Untyped(13)).build();
        assert!(matches!(parse(bytes), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn tipo_de_elemento_desconocido_es_corrupt() {
        let bytes = GgufBuilder::v3()
            .kv("a", TestValue::Array(99, Vec::new()))
            .build();
        assert!(matches!(parse(bytes), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn array_con_longitud_imposible_es_error_sin_reservar() {
        let mut bytes = GgufBuilder::v3()
            .kv("a", TestValue::Array(10, Vec::new()))
            .build();
        let length_start = bytes.len() - 8;
        bytes[length_start..].copy_from_slice(&u64::MAX.to_le_bytes());
        assert!(matches!(parse(bytes), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn array_de_strings_con_longitud_imposible_es_truncated() {
        let mut bytes = GgufBuilder::v3()
            .kv("a", TestValue::Array(8, Vec::new()))
            .build();
        let length_start = bytes.len() - 8;
        bytes[length_start..].copy_from_slice(&u64::MAX.to_le_bytes());
        assert!(matches!(parse(bytes), Err(GgufError::Truncated { .. })));
    }

    #[test]
    fn clave_demasiado_larga_es_corrupt() {
        let key = "k".repeat(65_536);
        let bytes = GgufBuilder::v3().kv(&key, TestValue::U8(1)).build();
        assert!(matches!(parse(bytes), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn clave_de_longitud_maxima_es_valida() {
        let key = "k".repeat(65_535);
        let bytes = GgufBuilder::v3().kv(&key, TestValue::U8(1)).build();
        assert_eq!(parse(bytes).unwrap().len(), 1);
    }

    #[test]
    fn as_u64_acepta_enteros_no_negativos() {
        assert_eq!(MetaValue::U16(4096).as_u64(), Some(4096));
        assert_eq!(MetaValue::I32(4096).as_u64(), Some(4096));
        assert_eq!(MetaValue::U64(8192).as_u64(), Some(8192));
        assert_eq!(MetaValue::U8(1).as_u64(), Some(1));
        assert_eq!(MetaValue::I8(0).as_u64(), Some(0));
        assert_eq!(MetaValue::I16(1).as_u64(), Some(1));
        assert_eq!(MetaValue::U32(1).as_u64(), Some(1));
        assert_eq!(MetaValue::I64(1).as_u64(), Some(1));
    }

    #[test]
    fn as_u64_rechaza_negativos_y_no_enteros() {
        assert_eq!(MetaValue::I32(-1).as_u64(), None);
        assert_eq!(MetaValue::I64(-1).as_u64(), None);
        assert_eq!(MetaValue::F32(1.0).as_u64(), None);
        assert_eq!(MetaValue::F64(1.0).as_u64(), None);
        assert_eq!(MetaValue::Bool(true).as_u64(), None);
        assert_eq!(MetaValue::String("1".to_string()).as_u64(), None);
    }

    fn read_through_tensor_infos(bytes: Vec<u8>) -> Result<u64, GgufError> {
        let mut reader = ByteReader::new(Cursor::new(bytes), Endian::Little)?;
        let header = read_header(&mut reader)?;
        read_metadata(&mut reader, header.kv_count, |_| true)?;
        count_parameters(&mut reader, header.tensor_count)?;
        Ok(reader.position())
    }

    /// T4 amplía la comprobación al fichero completo con el resumen.
    #[test]
    fn truncar_en_cada_offset_devuelve_error() {
        let full = all_scalars(GgufBuilder::v3())
            .kv("tokens", tokens(4))
            .kv("nested", nested(3))
            .tensor("a", &[4, 8])
            .tensor("b", &[4])
            .build();
        let tensor_infos_end = read_through_tensor_infos(full.clone()).unwrap();
        assert_eq!(tensor_infos_end, full.len() as u64);
        for len in 0..full.len() {
            assert!(
                read_through_tensor_infos(full[..len].to_vec()).is_err(),
                "offset {len}"
            );
        }
    }
}
