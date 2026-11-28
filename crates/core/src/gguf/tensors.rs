//! Infos de tensor: se recorren para contar parámetros y calcular dónde
//! terminan los datos, sin leerlos.

use std::io::{Read, Seek};

use super::error::GgufError;
use super::ggml_type::{GgmlTypeLayout, ggml_type_layout};
use super::reader::ByteReader;

const MAX_TENSOR_NAME_BYTES: u64 = 65_535;
const MAX_DIMS: u32 = 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TensorTotals {
    pub parameter_count: u64,
    /// Fin de los datos de tensor, relativo al inicio de la zona de datos.
    pub data_len: u64,
}

struct TensorInfo {
    dims: Vec<u64>,
    ggml_type: u32,
    offset: u64,
}

impl TensorInfo {
    fn elements(&self) -> Result<u64, GgufError> {
        self.dims.iter().try_fold(1u64, |acc, dim| {
            acc.checked_mul(*dim)
                .ok_or_else(|| overflow("producto de dimensiones"))
        })
    }

    /// Fin de sus datos (`offset` + bytes). Un tipo desconocido solo aporta su
    /// `offset` como cota inferior.
    fn data_end(&self) -> Result<u64, GgufError> {
        match ggml_type_layout(self.ggml_type) {
            GgmlTypeLayout::Retired => Err(GgufError::Corrupt(format!(
                "tipo ggml retirado: {}",
                self.ggml_type
            ))),
            GgmlTypeLayout::Unknown => Ok(self.offset),
            GgmlTypeLayout::Known {
                block_size,
                type_size,
            } => {
                let bytes = self.byte_len(block_size, type_size)?;
                self.offset
                    .checked_add(bytes)
                    .ok_or_else(|| overflow("fin de los datos del tensor"))
            }
        }
    }

    /// `ne[0] / block_size × type_size × ne[1] × ne[2] × ne[3]`.
    fn byte_len(&self, block_size: u64, type_size: u64) -> Result<u64, GgufError> {
        let row_len = self.dims[0];
        if !row_len.is_multiple_of(block_size) {
            return Err(GgufError::Corrupt(format!(
                "primera dimensión ({row_len}) no múltiplo del tamaño de bloque ({block_size})"
            )));
        }
        self.dims[1..]
            .iter()
            .fold(
                (row_len / block_size).checked_mul(type_size),
                |bytes, dim| bytes?.checked_mul(*dim),
            )
            .ok_or_else(|| overflow("bytes del tensor"))
    }
}

/// Recorre las infos de todos los tensores. `tensor_count` ya viene acotado
/// por `read_header`.
pub fn read_tensor_infos<R: Read + Seek>(
    reader: &mut ByteReader<R>,
    tensor_count: u64,
) -> Result<TensorTotals, GgufError> {
    let mut totals = TensorTotals {
        parameter_count: 0,
        data_len: 0,
    };
    for _ in 0..tensor_count {
        let info = read_tensor_info(reader)?;
        totals.parameter_count = totals
            .parameter_count
            .checked_add(info.elements()?)
            .ok_or_else(|| overflow("suma de parámetros"))?;
        totals.data_len = totals.data_len.max(info.data_end()?);
    }
    Ok(totals)
}

fn read_tensor_info<R: Read + Seek>(reader: &mut ByteReader<R>) -> Result<TensorInfo, GgufError> {
    skip_name(reader)?;
    let n_dims = reader.read_u32()?;
    if !(1..=MAX_DIMS).contains(&n_dims) {
        return Err(GgufError::Corrupt(format!(
            "tensor con {n_dims} dimensiones"
        )));
    }
    let dims = (0..n_dims)
        .map(|_| reader.read_u64())
        .collect::<Result<Vec<_>, _>>()?;
    Ok(TensorInfo {
        dims,
        ggml_type: reader.read_u32()?,
        offset: reader.read_u64()?,
    })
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
    fn totals(bytes: Vec<u8>, tensor_count: u64) -> Result<TensorTotals, GgufError> {
        let mut reader = ByteReader::new(Cursor::new(bytes), Endian::Little)?;
        reader.skip(HEADER_BYTES)?;
        read_tensor_infos(&mut reader, tensor_count)
    }

    fn count(bytes: Vec<u8>, tensor_count: u64) -> Result<u64, GgufError> {
        totals(bytes, tensor_count).map(|totals| totals.parameter_count)
    }

    fn data_len_of(builder: GgufBuilder) -> u64 {
        totals(builder.build(), 1).unwrap().data_len
    }

    fn assert_corrupt<T: std::fmt::Debug>(result: Result<T, GgufError>) {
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

    #[test]
    fn bytes_q4_k_con_literal() {
        let builder = GgufBuilder::v3().tensor_with("a", &[512, 3], 12, 0);
        assert_eq!(data_len_of(builder), 864);
    }

    #[test]
    fn bytes_q8_0_con_literal() {
        let builder = GgufBuilder::v3().tensor_with("a", &[64, 2], 8, 0);
        assert_eq!(data_len_of(builder), 136);
    }

    #[test]
    fn bytes_f16_con_literal() {
        let builder = GgufBuilder::v3().tensor_with("a", &[10, 3], 1, 0);
        assert_eq!(data_len_of(builder), 60);
    }

    #[test]
    fn fin_es_el_maximo_no_el_ultimo() {
        let bytes = GgufBuilder::v3()
            .tensor_with("a", &[8], 0, 64)
            .tensor_with("b", &[4], 0, 0)
            .build();
        assert_eq!(totals(bytes, 2).unwrap().data_len, 96);
    }

    #[test]
    fn sin_tensores_data_len_cero() {
        let expected = TensorTotals {
            parameter_count: 0,
            data_len: 0,
        };
        assert_eq!(totals(GgufBuilder::v3().build(), 0).unwrap(), expected);
    }

    #[test]
    fn primera_dimension_no_multiplo_de_bloque_es_corrupt() {
        let bytes = GgufBuilder::v3().tensor_with("a", &[16, 2], 8, 0).build();
        assert_corrupt(totals(bytes, 1));
    }

    #[test]
    fn fila_q4_k_no_multiplo_es_corrupt() {
        let bytes = GgufBuilder::v3().tensor_with("a", &[100], 12, 0).build();
        assert_corrupt(totals(bytes, 1));
    }

    #[test]
    fn tipo_ggml_retirado_es_corrupt() {
        for ggml_type in [31, 4] {
            let bytes = GgufBuilder::v3()
                .tensor_with("a", &[32], ggml_type, 0)
                .build();
            assert_corrupt(totals(bytes, 1));
        }
    }

    #[test]
    fn tipo_ggml_desconocido_aporta_su_offset() {
        let bytes = GgufBuilder::v3().tensor_with("a", &[4], 1000, 100).build();
        let expected = TensorTotals {
            parameter_count: 4,
            data_len: 100,
        };
        assert_eq!(totals(bytes, 1).unwrap(), expected);
    }

    #[test]
    fn fin_de_datos_desbordado_es_corrupt() {
        let bytes = GgufBuilder::v3()
            .tensor_with("a", &[4], 0, u64::MAX - 8)
            .build();
        assert_corrupt(totals(bytes, 1));
    }

    #[test]
    fn bytes_de_tensor_desbordados_es_corrupt() {
        let bytes = GgufBuilder::v3()
            .tensor_with("a", &[u64::MAX / 2], 0, 0)
            .build();
        assert_corrupt(totals(bytes, 1));
    }
}
