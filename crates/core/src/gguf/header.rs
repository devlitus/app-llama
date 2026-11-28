//! Cabecera GGUF: magic, versión, endianness y contadores.

use std::io::{Read, Seek};

use super::error::GgufError;
use super::reader::{ByteReader, Endian};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GgufHeader {
    pub version: u32,
    pub endian: Endian,
    pub tensor_count: u64,
    pub kv_count: u64,
}

const MAGIC: u32 = 0x4655_4747; // "GGUF" leído en little-endian
const SUPPORTED_VERSIONS: [u32; 2] = [2, 3];
/// Tamaño mínimo de un KV: clave vacía (8) + tipo (4) + valor de 1 byte.
const MIN_KV_BYTES: u64 = 13;
/// Tamaño mínimo de la info de un tensor: nombre vacío (8) + n_dims (4) + 1 dimensión (8) + tipo (4) + offset (8).
const MIN_TENSOR_INFO_BYTES: u64 = 32;

/// Lee la cabecera y deja el lector con la endianness del fichero.
pub fn read_header<R: Read + Seek>(reader: &mut ByteReader<R>) -> Result<GgufHeader, GgufError> {
    reader.set_endian(Endian::Little);
    if reader.read_u32()? != MAGIC {
        return Err(GgufError::NotGguf);
    }
    let (version, endian) = read_version(reader)?;
    reader.set_endian(endian);
    let tensor_count = reader.read_u64()?;
    let kv_count = reader.read_u64()?;
    ensure_count_fits(reader, kv_count, MIN_KV_BYTES, "metadatos")?;
    ensure_count_fits(reader, tensor_count, MIN_TENSOR_INFO_BYTES, "tensores")?;
    Ok(GgufHeader {
        version,
        endian,
        tensor_count,
        kv_count,
    })
}

/// El formato no señaliza la endianness: se deduce de la versión, que solo
/// vale 2 o 3 en el orden correcto.
fn read_version<R: Read + Seek>(reader: &mut ByteReader<R>) -> Result<(u32, Endian), GgufError> {
    let little = reader.read_u32()?;
    if SUPPORTED_VERSIONS.contains(&little) {
        return Ok((little, Endian::Little));
    }
    let big = little.swap_bytes();
    if SUPPORTED_VERSIONS.contains(&big) {
        return Ok((big, Endian::Big));
    }
    Err(GgufError::UnsupportedVersion(little))
}

fn ensure_count_fits<R: Read + Seek>(
    reader: &ByteReader<R>,
    count: u64,
    min_bytes_each: u64,
    what: &str,
) -> Result<(), GgufError> {
    if count > reader.remaining() / min_bytes_each {
        return Err(GgufError::Corrupt(format!(
            "número de {what} imposible: {count}"
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::gguf::test_support::{GgufBuilder, HEADER_BYTES, TestValue};

    fn header_of(bytes: Vec<u8>) -> Result<GgufHeader, GgufError> {
        let mut reader = ByteReader::new(Cursor::new(bytes), Endian::Little)?;
        read_header(&mut reader)
    }

    fn five_kvs(builder: GgufBuilder) -> GgufBuilder {
        (0..5).fold(builder, |b, i| b.kv(&format!("k{i}"), TestValue::U32(i)))
    }

    #[test]
    fn cabecera_v3_little_endian() {
        let bytes = five_kvs(GgufBuilder::v3())
            .tensor("a", &[2])
            .tensor("b", &[3])
            .build();
        let header = header_of(bytes).unwrap();
        assert_eq!(
            header,
            GgufHeader {
                version: 3,
                endian: Endian::Little,
                tensor_count: 2,
                kv_count: 5
            }
        );
    }

    #[test]
    fn cabecera_v2_little_endian() {
        let header = header_of(GgufBuilder::v2().build()).unwrap();
        assert_eq!(header.version, 2);
        assert_eq!(header.endian, Endian::Little);
    }

    #[test]
    fn cabecera_v3_big_endian() {
        let bytes = five_kvs(GgufBuilder::v3().big_endian()).build();
        let header = header_of(bytes).unwrap();
        assert_eq!(header.version, 3);
        assert_eq!(header.endian, Endian::Big);
        assert_eq!(header.kv_count, 5);
    }

    #[test]
    fn el_lector_queda_con_la_endianness_detectada() {
        let bytes = GgufBuilder::v3()
            .big_endian()
            .kv("k", TestValue::U32(1))
            .build();
        let mut reader = ByteReader::new(Cursor::new(bytes), Endian::Little).unwrap();
        read_header(&mut reader).unwrap();
        assert_eq!(reader.position(), HEADER_BYTES);
        assert_eq!(reader.read_u64().unwrap(), 1);
    }

    #[test]
    fn magic_incorrecto_es_not_gguf() {
        let bytes = GgufBuilder::v3().magic(*b"GGML").build();
        assert!(matches!(header_of(bytes), Err(GgufError::NotGguf)));
    }

    #[test]
    fn version_1_no_soportada() {
        let bytes = GgufBuilder::v3().version(1).build();
        assert!(matches!(
            header_of(bytes),
            Err(GgufError::UnsupportedVersion(1))
        ));
    }

    #[test]
    fn version_futura_no_soportada() {
        let bytes = GgufBuilder::v3().version(4).build();
        assert!(matches!(
            header_of(bytes),
            Err(GgufError::UnsupportedVersion(4))
        ));
    }

    #[test]
    fn kv_count_imposible_es_corrupt() {
        let bytes = GgufBuilder::v3()
            .declared_kv_count(u64::MAX)
            .tensor_data(100)
            .build();
        assert!(matches!(header_of(bytes), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn tensor_count_imposible_es_corrupt() {
        let bytes = GgufBuilder::v3()
            .declared_tensor_count(u64::MAX)
            .tensor_data(100)
            .build();
        assert!(matches!(header_of(bytes), Err(GgufError::Corrupt(_))));
    }

    /// Bytes que quedan tras la cabecera en `builder_with_1024_remaining`.
    const REMAINING_BYTES: usize = 1024;
    /// Con 1024 bytes restantes: 1024 / 13 = 78 KV y 1024 / 32 = 32 tensores.
    /// Los divisores vecinos (12, 14, 28, 31, 33) dan límites distintos.
    const KV_LIMIT: u64 = 78;
    const TENSOR_LIMIT: u64 = 32;

    /// Datos de tensor alineados a 32 tras la cabecera (24 bytes): 8 de relleno
    /// más 1016 de datos dejan exactamente 1024 bytes.
    fn builder_with_1024_remaining() -> GgufBuilder {
        let builder = GgufBuilder::v3().tensor_data(1016);
        assert_eq!(
            builder.build().len() - HEADER_BYTES as usize,
            REMAINING_BYTES
        );
        builder
    }

    #[test]
    fn kv_count_en_el_limite_se_acepta() {
        let builder = builder_with_1024_remaining().declared_kv_count(KV_LIMIT);
        assert_eq!(header_of(builder.build()).unwrap().kv_count, KV_LIMIT);
    }

    #[test]
    fn kv_count_sobre_el_limite_es_corrupt() {
        let builder = builder_with_1024_remaining().declared_kv_count(KV_LIMIT + 1);
        assert!(matches!(
            header_of(builder.build()),
            Err(GgufError::Corrupt(_))
        ));
    }

    #[test]
    fn tensor_count_en_el_limite_se_acepta() {
        let builder = builder_with_1024_remaining().declared_tensor_count(TENSOR_LIMIT);
        assert_eq!(
            header_of(builder.build()).unwrap().tensor_count,
            TENSOR_LIMIT
        );
    }

    #[test]
    fn tensor_count_sobre_el_limite_es_corrupt() {
        let builder = builder_with_1024_remaining().declared_tensor_count(TENSOR_LIMIT + 1);
        assert!(matches!(
            header_of(builder.build()),
            Err(GgufError::Corrupt(_))
        ));
    }

    #[test]
    fn cabecera_truncada_es_truncated() {
        let bytes = GgufBuilder::v3().build();
        let result = header_of(bytes[..10].to_vec());
        assert!(matches!(result, Err(GgufError::Truncated { .. })));
    }
}
