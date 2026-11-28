//! Infos de tensor: se recorren para contar parámetros sin leer sus datos.

use std::io::{Read, Seek};

use super::error::GgufError;
use super::reader::ByteReader;

const MAX_TENSOR_NAME_BYTES: u64 = 65_535;
const MAX_DIMS: u32 = 4;
/// Tipo de dato (u32) y offset (u64) que siguen a las dimensiones.
const TYPE_AND_OFFSET_BYTES: u64 = 12;

/// Suma los elementos de todos los tensores. `tensor_count` ya viene acotado
/// por `read_header`.
pub fn count_parameters<R: Read + Seek>(
    reader: &mut ByteReader<R>,
    tensor_count: u64,
) -> Result<u64, GgufError> {
    let mut total: u64 = 0;
    for _ in 0..tensor_count {
        let elements = skip_tensor_info(reader)?;
        total = total
            .checked_add(elements)
            .ok_or_else(|| overflow("suma de parámetros"))?;
    }
    Ok(total)
}

/// Salta una info de tensor y devuelve su número de elementos.
fn skip_tensor_info<R: Read + Seek>(reader: &mut ByteReader<R>) -> Result<u64, GgufError> {
    skip_name(reader)?;
    let n_dims = reader.read_u32()?;
    if !(1..=MAX_DIMS).contains(&n_dims) {
        return Err(GgufError::Corrupt(format!(
            "tensor con {n_dims} dimensiones"
        )));
    }
    let mut elements: u64 = 1;
    for _ in 0..n_dims {
        elements = elements
            .checked_mul(reader.read_u64()?)
            .ok_or_else(|| overflow("producto de dimensiones"))?;
    }
    reader.skip(TYPE_AND_OFFSET_BYTES)?;
    Ok(elements)
}

/// El nombre no se necesita: se valida su longitud y se salta sin reservar memoria.
fn skip_name<R: Read + Seek>(reader: &mut ByteReader<R>) -> Result<(), GgufError> {
    let length = reader.read_u64()?;
    if length > MAX_TENSOR_NAME_BYTES {
        return Err(GgufError::Corrupt(format!(
            "nombre de tensor demasiado largo: {length} bytes"
        )));
    }
    reader.skip(length)
}

fn overflow(what: &str) -> GgufError {
    GgufError::Corrupt(format!("desbordamiento en {what}"))
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::gguf::reader::Endian;
    use crate::gguf::test_support::{GgufBuilder, HEADER_BYTES};

    /// Salta la cabecera a mano: `read_header` rechazaría un `tensor_count`
    /// cuyas infos (de menos de 32 bytes) no caben, y aquí se prueban esas infos.
    fn count(bytes: Vec<u8>, tensor_count: u64) -> Result<u64, GgufError> {
        let mut reader = ByteReader::new(Cursor::new(bytes), Endian::Little)?;
        reader.skip(HEADER_BYTES)?;
        count_parameters(&mut reader, tensor_count)
    }

    fn assert_corrupt(result: Result<u64, GgufError>) {
        assert!(matches!(result, Err(GgufError::Corrupt(_))), "{result:?}");
    }

    #[test]
    fn cuenta_parametros_de_dos_tensores() {
        let bytes = GgufBuilder::v3()
            .tensor("a", &[4096, 32_000])
            .tensor("b", &[4096])
            .build();
        assert_eq!(count(bytes, 2).unwrap(), 131_076_096);
    }

    #[test]
    fn sin_tensores_son_cero_parametros() {
        assert_eq!(count(GgufBuilder::v3().build(), 0).unwrap(), 0);
    }

    #[test]
    fn n_dims_cero_es_corrupt() {
        let bytes = GgufBuilder::v3().tensor("a", &[]).build();
        assert_corrupt(count(bytes, 1));
    }

    #[test]
    fn n_dims_cinco_es_corrupt() {
        let bytes = GgufBuilder::v3().tensor("a", &[1, 1, 1, 1, 1]).build();
        assert_corrupt(count(bytes, 1));
    }

    #[test]
    fn cuatro_dimensiones_son_validas() {
        let bytes = GgufBuilder::v3().tensor("a", &[2, 3, 4, 5]).build();
        assert_eq!(count(bytes, 1).unwrap(), 120);
    }

    #[test]
    fn producto_desbordado_es_corrupt() {
        let bytes = GgufBuilder::v3().tensor("a", &[u64::MAX, 2]).build();
        assert_corrupt(count(bytes, 1));
    }

    #[test]
    fn suma_desbordada_es_corrupt() {
        let half = u64::MAX / 2 + 1;
        let bytes = GgufBuilder::v3()
            .tensor("a", &[half])
            .tensor("b", &[half])
            .build();
        assert_corrupt(count(bytes, 2));
    }

    #[test]
    fn nombre_de_tensor_de_longitud_maxima_se_acepta() {
        let name = "n".repeat(65_535);
        let bytes = GgufBuilder::v3().tensor(&name, &[7]).build();
        assert_eq!(count(bytes, 1).unwrap(), 7);
    }

    #[test]
    fn nombre_de_tensor_demasiado_largo_es_corrupt() {
        let name = "n".repeat(MAX_TENSOR_NAME_BYTES as usize + 1);
        let bytes = GgufBuilder::v3().tensor(&name, &[1]).build();
        assert_corrupt(count(bytes, 1));
    }

    #[test]
    fn info_de_tensor_truncada_es_truncated() {
        let bytes = GgufBuilder::v3()
            .tensor("a", &[2])
            .tensor("b", &[3, 4])
            .build();
        // Cabecera 24 + tensor "a" 33 + nombre de "b" 9 + n_dims 4 = 70; 4 bytes más
        // dejan la primera dimensión de "b" a medias.
        let result = count(bytes[..74].to_vec(), 2);
        assert!(matches!(result, Err(GgufError::Truncated { .. })));
    }
}
