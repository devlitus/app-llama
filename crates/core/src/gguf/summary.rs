//! Resumen de un GGUF: solo cabecera, metadatos pedidos e infos de tensor.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{BufReader, Read, Seek};
use std::path::Path;

use serde::Serialize;

use super::error::GgufError;
use super::file_type::file_type_label;
use super::header::{GgufHeader, read_header};
use super::metadata::{MetaValue, read_metadata};
use super::reader::{ByteReader, Endian};
use super::tensors::read_tensor_infos;
use crate::config::ProviderSampling;
use crate::hf::extract_quant;

type Metadata = BTreeMap<String, MetaValue>;

const FIXED_KEYS: [&str; 9] = [
    "general.alignment",
    "general.architecture",
    "general.name",
    "general.size_label",
    "general.file_type",
    "tokenizer.chat_template",
    "split.no",
    "split.count",
    "split.tensors.count",
];
const SAMPLING_TEMP: &str = "general.sampling.temp";
const SAMPLING_TOP_P: &str = "general.sampling.top_p";
const SAMPLING_TOP_K: &str = "general.sampling.top_k";
const SAMPLING_MIN_P: &str = "general.sampling.min_p";
const SAMPLING_PENALTY_REPEAT: &str = "general.sampling.penalty_repeat";
const SAMPLING_KEYS: [&str; 5] = [
    SAMPLING_TEMP,
    SAMPLING_TOP_P,
    SAMPLING_TOP_K,
    SAMPLING_MIN_P,
    SAMPLING_PENALTY_REPEAT,
];
const DEFAULT_ALIGNMENT: u64 = 32;
const CONTEXT_LENGTH_SUFFIX: &str = ".context_length";
const BLOCK_COUNT_SUFFIX: &str = ".block_count";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SplitMeta {
    pub no: u64,
    pub count: u64,
    pub tensors_count: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct GgufSummary {
    pub version: u32,
    pub architecture: Option<String>,
    pub name: Option<String>,
    pub context_length: Option<u64>,
    pub block_count: Option<u64>,
    pub parameter_count: u64,
    pub size_label: Option<String>,
    pub quantization: Option<String>,
    pub chat_template: Option<String>,
    pub split: Option<SplitMeta>,
    pub tensor_count: u64,
    /// Ajustes de muestreo que publica el GGUF; la Biblioteca no los muestra.
    #[serde(skip)]
    pub sampling: ProviderSampling,
}

/// Abre el fichero y lee su resumen; la cuantización de reserva sale de su nombre.
pub fn read_summary(path: &Path) -> Result<GgufSummary, GgufError> {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    read_summary_from(BufReader::new(File::open(path)?), &file_name)
}

pub fn read_summary_from<R: Read + Seek>(
    reader: R,
    file_name: &str,
) -> Result<GgufSummary, GgufError> {
    let mut reader = ByteReader::new(reader, Endian::Little)?;
    let header = read_header(&mut reader)?;
    let metadata = read_metadata(&mut reader, header.kv_count, is_wanted_key)?;
    let alignment = alignment(&metadata)?;
    let totals = read_tensor_infos(&mut reader, header.tensor_count)?;
    if header.tensor_count > 0 {
        ensure_tensor_data_present(&reader, alignment, totals.data_len)?;
    }
    Ok(build_summary(
        &header,
        &metadata,
        totals.parameter_count,
        file_name,
    ))
}

/// `general.alignment` solo se acepta como `u32` potencia de dos (como `gguf.cpp`).
fn alignment(metadata: &Metadata) -> Result<u64, GgufError> {
    match metadata.get("general.alignment") {
        None => Ok(DEFAULT_ALIGNMENT),
        Some(MetaValue::U32(value)) if value.is_power_of_two() => Ok(u64::from(*value)),
        Some(other) => Err(GgufError::Corrupt(format!(
            "general.alignment inválido: {other:?}"
        ))),
    }
}

/// Comprueba, sin leerlos, que el fichero llega hasta el final de los datos de
/// tensor (relleno de alineación incluido), como exige llama.cpp al cargar.
fn ensure_tensor_data_present<R: Read + Seek>(
    reader: &ByteReader<R>,
    alignment: u64,
    data_len: u64,
) -> Result<(), GgufError> {
    let position = reader.position();
    let data_start = position
        .checked_next_multiple_of(alignment)
        .ok_or_else(|| overflow("inicio de los datos de tensor"))?;
    let needed = (data_start - position)
        .checked_add(data_len)
        .ok_or_else(|| overflow("fin de los datos de tensor"))?;
    reader.ensure_available(needed)
}

fn overflow(what: &str) -> GgufError {
    GgufError::Corrupt(format!("desbordamiento en {what}"))
}

fn is_wanted_key(key: &str) -> bool {
    FIXED_KEYS.contains(&key)
        || SAMPLING_KEYS.contains(&key)
        || key.ends_with(CONTEXT_LENGTH_SUFFIX)
        || key.ends_with(BLOCK_COUNT_SUFFIX)
}

fn build_summary(
    header: &GgufHeader,
    metadata: &Metadata,
    parameter_count: u64,
    file_name: &str,
) -> GgufSummary {
    let architecture = text(metadata, "general.architecture");
    // El orden de los KV no está garantizado: las claves por arquitectura se
    // resuelven cuando ya se conoce `general.architecture`.
    let by_architecture = |suffix: &str| {
        let key = format!("{}{suffix}", architecture.as_deref()?);
        number(metadata, &key)
    };
    GgufSummary {
        version: header.version,
        context_length: by_architecture(CONTEXT_LENGTH_SUFFIX),
        block_count: by_architecture(BLOCK_COUNT_SUFFIX),
        name: text(metadata, "general.name"),
        size_label: text(metadata, "general.size_label"),
        quantization: quantization(metadata, file_name),
        chat_template: text(metadata, "tokenizer.chat_template"),
        split: split_meta(metadata),
        architecture,
        parameter_count,
        tensor_count: header.tensor_count,
        sampling: sampling(metadata),
    }
}

fn sampling(metadata: &Metadata) -> ProviderSampling {
    let float = |key: &str| Some(metadata.get(key)?.as_f64()? as f32);
    ProviderSampling {
        temperature: float(SAMPLING_TEMP),
        top_p: float(SAMPLING_TOP_P),
        top_k: number(metadata, SAMPLING_TOP_K).and_then(|k| u32::try_from(k).ok()),
        min_p: float(SAMPLING_MIN_P),
        repeat_penalty: float(SAMPLING_PENALTY_REPEAT),
    }
    .validated()
}

fn quantization(metadata: &Metadata, file_name: &str) -> Option<String> {
    number(metadata, "general.file_type")
        .and_then(|file_type| u32::try_from(file_type).ok())
        .and_then(file_type_label)
        .map(str::to_string)
        .or_else(|| extract_quant(file_name))
}

fn split_meta(metadata: &Metadata) -> Option<SplitMeta> {
    Some(SplitMeta {
        no: number(metadata, "split.no")?,
        count: number(metadata, "split.count")?,
        tensors_count: number(metadata, "split.tensors.count")?,
    })
}

fn text(metadata: &Metadata, key: &str) -> Option<String> {
    match metadata.get(key)? {
        MetaValue::String(value) => Some(value.clone()),
        _ => None,
    }
}

fn number(metadata: &Metadata, key: &str) -> Option<u64> {
    metadata.get(key)?.as_u64()
}

#[cfg(test)]
mod tests {
    use std::io::{self, Cursor, Read, Seek, SeekFrom};

    use super::*;
    use crate::gguf::test_support::{GgufBuilder, TestValue, all_scalars, nested, tokens};

    const FILE_NAME: &str = "modelo.gguf";

    fn string(value: &str) -> TestValue {
        TestValue::Str(value.to_string())
    }

    /// KV y tensores del CA1; el builder indica versión y endianness.
    fn ca1(builder: GgufBuilder) -> GgufBuilder {
        builder
            .kv("general.architecture", string("llama"))
            .kv("general.name", string("Llama"))
            .kv("general.size_label", string("7B"))
            .kv("general.file_type", TestValue::U32(15))
            .kv("llama.context_length", TestValue::U32(4096))
            .kv("llama.block_count", TestValue::U32(32))
            .kv("tokenizer.chat_template", string("{{x}}"))
            .tensor("token_embd.weight", &[4096, 32000])
            .tensor("output_norm.weight", &[4096])
    }

    fn summary_of(bytes: Vec<u8>, file_name: &str) -> Result<GgufSummary, GgufError> {
        read_summary_from(Cursor::new(bytes), file_name)
    }

    fn assert_ca1(summary: &GgufSummary, version: u32) {
        assert_eq!(summary.version, version);
        assert_eq!(summary.architecture.as_deref(), Some("llama"));
        assert_eq!(summary.name.as_deref(), Some("Llama"));
        assert_eq!(summary.size_label.as_deref(), Some("7B"));
        assert_eq!(summary.context_length, Some(4096));
        assert_eq!(summary.block_count, Some(32));
        assert_eq!(summary.parameter_count, 131_076_096);
        assert_eq!(summary.quantization.as_deref(), Some("Q4_K_M"));
        assert_eq!(summary.chat_template.as_deref(), Some("{{x}}"));
        assert_eq!(summary.split, None);
        assert_eq!(summary.tensor_count, 2);
    }

    #[test]
    fn resumen_completo_v3() {
        let summary = summary_of(ca1(GgufBuilder::v3()).build(), FILE_NAME).unwrap();
        assert_ca1(&summary, 3);
    }

    #[test]
    fn resumen_completo_v2() {
        let summary = summary_of(ca1(GgufBuilder::v2()).build(), FILE_NAME).unwrap();
        assert_ca1(&summary, 2);
    }

    #[test]
    fn resumen_big_endian() {
        let bytes = ca1(GgufBuilder::v3().big_endian()).build();
        assert_ca1(&summary_of(bytes, FILE_NAME).unwrap(), 3);
    }

    #[test]
    fn contexto_antes_que_arquitectura() {
        let bytes = GgufBuilder::v3()
            .kv("qwen2.context_length", TestValue::U32(32768))
            .kv("qwen2.block_count", TestValue::U32(28))
            .kv("general.architecture", string("qwen2"))
            .build();
        let summary = summary_of(bytes, FILE_NAME).unwrap();
        assert_eq!(summary.context_length, Some(32768));
        assert_eq!(summary.block_count, Some(28));
    }

    #[test]
    fn contexto_de_otra_arquitectura_se_ignora() {
        let bytes = GgufBuilder::v3()
            .kv("general.architecture", string("llama"))
            .kv("qwen2.context_length", TestValue::U32(32768))
            .kv("qwen2.block_count", TestValue::U32(28))
            .build();
        let summary = summary_of(bytes, FILE_NAME).unwrap();
        assert_eq!(summary.context_length, None);
        assert_eq!(summary.block_count, None);
    }

    #[test]
    fn contexto_u32_y_u64() {
        for value in [TestValue::U32(8192), TestValue::U64(8192)] {
            let bytes = GgufBuilder::v3()
                .kv("general.architecture", string("llama"))
                .kv("llama.context_length", value)
                .build();
            let summary = summary_of(bytes, FILE_NAME).unwrap();
            assert_eq!(summary.context_length, Some(8192));
        }
    }

    #[test]
    fn contexto_negativo_se_ignora() {
        let bytes = GgufBuilder::v3()
            .kv("general.architecture", string("llama"))
            .kv("llama.context_length", TestValue::I32(-1))
            .build();
        assert_eq!(summary_of(bytes, FILE_NAME).unwrap().context_length, None);
    }

    #[test]
    fn sin_arquitectura_no_falla() {
        let bytes = GgufBuilder::v3()
            .kv("llama.context_length", TestValue::U32(4096))
            .kv("llama.block_count", TestValue::U32(32))
            .build();
        let summary = summary_of(bytes, FILE_NAME).unwrap();
        assert_eq!(summary.architecture, None);
        assert_eq!(summary.context_length, None);
        assert_eq!(summary.block_count, None);
    }

    #[test]
    fn file_type_desconocido_recurre_al_nombre() {
        let bytes = GgufBuilder::v3()
            .kv("general.file_type", TestValue::U32(1024))
            .build();
        let summary = summary_of(bytes, "x-Q8_0.gguf").unwrap();
        assert_eq!(summary.quantization.as_deref(), Some("Q8_0"));
    }

    #[test]
    fn file_type_conocido_gana_al_nombre() {
        let bytes = GgufBuilder::v3()
            .kv("general.file_type", TestValue::U32(15))
            .build();
        let summary = summary_of(bytes, "x-Q8_0.gguf").unwrap();
        assert_eq!(summary.quantization.as_deref(), Some("Q4_K_M"));
    }

    #[test]
    fn sin_file_type_usa_el_nombre() {
        let summary = summary_of(GgufBuilder::v3().build(), "x-Q5_K_S.gguf").unwrap();
        assert_eq!(summary.quantization.as_deref(), Some("Q5_K_S"));
    }

    #[test]
    fn sin_file_type_ni_nombre_reconocible() {
        let summary = summary_of(GgufBuilder::v3().build(), "modelo.gguf").unwrap();
        assert_eq!(summary.quantization, None);
    }

    #[test]
    fn plantilla_de_chat_grande() {
        let template = "x".repeat(200 * 1024);
        let bytes = GgufBuilder::v3()
            .kv("tokenizer.chat_template", string(&template))
            .build();
        let summary = summary_of(bytes, FILE_NAME).unwrap();
        assert_eq!(summary.chat_template, Some(template));
    }

    #[test]
    fn plantilla_de_chat_en_el_limite_se_conserva() {
        let template = "x".repeat(16_777_216);
        let bytes = GgufBuilder::v3()
            .kv("tokenizer.chat_template", string(&template))
            .build();
        let summary = summary_of(bytes, FILE_NAME).unwrap();
        assert_eq!(summary.chat_template.map(|t| t.len()), Some(16_777_216));
    }

    #[test]
    fn plantilla_de_chat_excesiva_es_corrupt() {
        let template = "x".repeat(16_777_217);
        let bytes = GgufBuilder::v3()
            .kv("tokenizer.chat_template", string(&template))
            .build();
        assert!(matches!(
            summary_of(bytes, FILE_NAME),
            Err(GgufError::Corrupt(_))
        ));
    }

    #[test]
    fn split_meta_con_tipos_de_gguf_split() {
        let bytes = GgufBuilder::v3()
            .kv("split.no", TestValue::U16(0))
            .kv("split.count", TestValue::U16(3))
            .kv("split.tensors.count", TestValue::I32(10))
            .build();
        let summary = summary_of(bytes, FILE_NAME).unwrap();
        assert_eq!(
            summary.split,
            Some(SplitMeta {
                no: 0,
                count: 3,
                tensors_count: 10
            })
        );
    }

    #[test]
    fn split_incompleto_en_metadatos_es_none() {
        let bytes = GgufBuilder::v3()
            .kv("split.no", TestValue::U16(0))
            .kv("split.count", TestValue::U16(3))
            .build();
        assert_eq!(summary_of(bytes, FILE_NAME).unwrap().split, None);
    }

    #[test]
    fn tipo_inesperado_en_clave_de_texto_se_ignora() {
        let bytes = GgufBuilder::v3()
            .kv("general.architecture", TestValue::U32(1))
            .build();
        assert_eq!(summary_of(bytes, FILE_NAME).unwrap().architecture, None);
    }

    /// Lector que cuenta los bytes que realmente se leen (los saltos no cuentan).
    struct CountingReader {
        inner: Cursor<Vec<u8>>,
        bytes_read: u64,
    }

    impl Read for CountingReader {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            let read = self.inner.read(buf)?;
            self.bytes_read += read as u64;
            Ok(read)
        }
    }

    impl Seek for CountingReader {
        fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
            self.inner.seek(pos)
        }
    }

    #[test]
    fn resumen_no_lee_datos_de_tensores() {
        const DATA_BYTES: usize = 8 * 1024 * 1024;
        let bytes = ca1(GgufBuilder::v3())
            .kv("filler", string(&"m".repeat(1024)))
            .tensor_with("datos", &[2_097_152], 0, 0)
            .tensor_data(DATA_BYTES)
            .build();
        let data_start = (bytes.len() - DATA_BYTES) as u64;
        let mut reader = CountingReader {
            inner: Cursor::new(bytes),
            bytes_read: 0,
        };
        let summary = read_summary_from(&mut reader, FILE_NAME).unwrap();
        assert_eq!(summary.parameter_count, 133_173_248);
        assert!(
            reader.bytes_read <= data_start,
            "leyó {}",
            reader.bytes_read
        );
        assert!(reader.bytes_read < data_start + 64 * 1024);
    }

    #[test]
    fn truncar_en_cada_offset_devuelve_error() {
        let without_data = all_scalars(GgufBuilder::v3())
            .kv("tokens", tokens(4))
            .kv("nested", nested(3))
            .kv("general.architecture", string("llama"))
            .tensor_with("a", &[4, 8], 0, 0)
            .tensor_with("b", &[32], 8, 128);
        // Sin datos el builder solo añade el relleno: su longitud es `data_start`.
        let data_start = without_data.build().len();
        let full = without_data.tensor_data(162).build();
        assert!(summary_of(full.clone(), FILE_NAME).is_ok());
        assert!(full.len() > data_start + 161);
        for len in 0..full.len() {
            assert!(
                summary_of(full[..len].to_vec(), FILE_NAME).is_err(),
                "offset {len}"
            );
        }
    }

    fn assert_truncated(result: Result<GgufSummary, GgufError>) {
        assert!(
            matches!(result, Err(GgufError::Truncated { .. })),
            "{result:?}"
        );
    }

    fn assert_corrupt(result: Result<GgufSummary, GgufError>) {
        assert!(matches!(result, Err(GgufError::Corrupt(_))), "{result:?}");
    }

    #[test]
    fn datos_de_tensor_incompletos_es_truncated() {
        let with_data = |len| {
            GgufBuilder::v3()
                .tensor_with("a", &[4, 8], 0, 0)
                .tensor_data(len)
                .build()
        };
        assert!(summary_of(with_data(128), FILE_NAME).is_ok());
        assert_truncated(summary_of(with_data(127), FILE_NAME));
    }

    #[test]
    fn datos_q4_k_y_q8_0_exactos() {
        let with_data = |len| {
            GgufBuilder::v3()
                .tensor_with("a", &[512, 3], 12, 0)
                .tensor_with("b", &[64, 2], 8, 864)
                .tensor_data(len)
                .build()
        };
        assert!(summary_of(with_data(1000), FILE_NAME).is_ok());
        assert_truncated(summary_of(with_data(999), FILE_NAME));
    }

    #[test]
    fn tipo_ggml_desconocido_no_falla() {
        let with_data = |len| {
            GgufBuilder::v3()
                .tensor_with("a", &[4], 1000, 64)
                .tensor_data(len)
                .build()
        };
        let summary = summary_of(with_data(64), FILE_NAME).unwrap();
        assert_eq!(summary.parameter_count, 4);
        assert_truncated(summary_of(with_data(63), FILE_NAME));
    }

    /// Longitud del fichero sin datos ni relleno: la posición tras las infos.
    fn position_after_infos(builder: GgufBuilder) -> usize {
        builder.data_alignment(1).build().len()
    }

    fn alignment_builder(filler_len: usize) -> GgufBuilder {
        GgufBuilder::v3()
            .kv("general.alignment", TestValue::U32(64))
            .kv("filler", string(&"f".repeat(filler_len)))
            .data_alignment(64)
            .tensor_with("a", &[8], 0, 0)
    }

    #[test]
    fn alineacion_personalizada_se_respeta() {
        let filler_len = (0..64)
            .find(|len| (1..=32).contains(&(position_after_infos(alignment_builder(*len)) % 64)))
            .unwrap();
        let full = alignment_builder(filler_len).tensor_data(32).build();
        assert!(summary_of(full.clone(), FILE_NAME).is_ok());
        assert_truncated(summary_of(full[..full.len() - 1].to_vec(), FILE_NAME));
    }

    #[test]
    fn alineacion_invalida_es_corrupt() {
        for alignment in [0, 48, 3] {
            let bytes = GgufBuilder::v3()
                .kv("general.alignment", TestValue::U32(alignment))
                .build();
            assert_corrupt(summary_of(bytes, FILE_NAME));
        }
    }

    #[test]
    fn alineacion_de_otro_tipo_es_corrupt() {
        for value in [TestValue::U64(32), TestValue::I32(32)] {
            let bytes = GgufBuilder::v3().kv("general.alignment", value).build();
            assert_corrupt(summary_of(bytes, FILE_NAME));
        }
    }

    #[test]
    fn alineacion_uno_es_valida() {
        let bytes = GgufBuilder::v3()
            .kv("general.alignment", TestValue::U32(1))
            .data_alignment(1)
            .tensor_with("a", &[2], 0, 0)
            .tensor_data(8)
            .build();
        assert!(summary_of(bytes, FILE_NAME).is_ok());
    }

    #[test]
    fn sin_tensores_no_exige_relleno() {
        let bytes = GgufBuilder::v3()
            .kv("general.architecture", string("llama"))
            .build();
        assert_ne!(bytes.len() % 32, 0);
        assert!(summary_of(bytes, FILE_NAME).is_ok());
    }

    #[test]
    fn relleno_mas_datos_desbordado_es_corrupt() {
        fn overflowing_builder() -> GgufBuilder {
            GgufBuilder::v3().tensor_with("a", &[1], 1000, u64::MAX)
        }
        assert_ne!(position_after_infos(overflowing_builder()) % 32, 0);
        let bytes = overflowing_builder().build();
        assert_corrupt(summary_of(bytes, FILE_NAME));
    }

    #[test]
    fn read_summary_lee_un_fichero_y_usa_su_nombre() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("modelo-Q6_K.gguf");
        std::fs::write(&path, GgufBuilder::v3().build()).unwrap();
        let summary = read_summary(&path).unwrap();
        assert_eq!(summary.quantization.as_deref(), Some("Q6_K"));
    }

    #[test]
    fn read_summary_de_fichero_inexistente_es_io() {
        let dir = tempfile::tempdir().unwrap();
        let result = read_summary(&dir.path().join("no-existe.gguf"));
        assert!(matches!(result, Err(GgufError::Io(_))));
    }

    fn sampling_of(kvs: Vec<(&str, TestValue)>) -> ProviderSampling {
        let builder = kvs
            .into_iter()
            .fold(GgufBuilder::v3(), |builder, (key, value)| {
                builder.kv(key, value)
            });
        summary_of(builder.build(), FILE_NAME).unwrap().sampling
    }

    #[test]
    fn muestreo_del_gguf_completo() {
        let sampling = sampling_of(vec![
            ("general.sampling.temp", TestValue::F32(0.6)),
            ("general.sampling.top_p", TestValue::F32(0.95)),
            ("general.sampling.top_k", TestValue::I32(20)),
            ("general.sampling.min_p", TestValue::F32(0.0)),
            ("general.sampling.penalty_repeat", TestValue::F32(1.05)),
        ]);
        assert_eq!(sampling.temperature, Some(0.6));
        assert_eq!(sampling.top_p, Some(0.95));
        assert_eq!(sampling.top_k, Some(20));
        assert_eq!(sampling.min_p, Some(0.0));
        assert_eq!(sampling.repeat_penalty, Some(1.05));
    }

    #[test]
    fn muestreo_del_gguf_ausente() {
        let summary = summary_of(ca1(GgufBuilder::v3()).build(), FILE_NAME).unwrap();
        assert!(summary.sampling.is_empty());
    }

    #[test]
    fn muestreo_top_k_negativo_se_ignora() {
        let sampling = sampling_of(vec![("general.sampling.top_k", TestValue::I32(-1))]);
        assert_eq!(sampling.top_k, None);
    }

    #[test]
    fn muestreo_tipo_erroneo_se_ignora() {
        let sampling = sampling_of(vec![("general.sampling.temp", string("0.6"))]);
        assert_eq!(sampling.temperature, None);
    }

    #[test]
    fn muestreo_fuera_de_rango_se_ignora() {
        let sampling = sampling_of(vec![("general.sampling.temp", TestValue::F32(5.0))]);
        assert_eq!(sampling.temperature, None);
    }

    #[test]
    fn muestreo_no_se_serializa() {
        let summary = summary_of(ca1(GgufBuilder::v3()).build(), FILE_NAME).unwrap();
        let json = serde_json::to_value(summary).unwrap();
        assert!(json.get("sampling").is_none());
    }
}
