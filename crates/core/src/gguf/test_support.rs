//! Constructor de GGUF sintéticos para los tests del módulo.

const MAGIC: &[u8; 4] = b"GGUF";
const DEFAULT_ALIGNMENT: usize = 32;
/// Tipo ggml inexistente: sus tensores no aportan bytes de datos al resumen.
pub const UNKNOWN_GGML_TYPE: u32 = 1000;
/// Magic (4) + versión (4) + nº de tensores (8) + nº de KV (8).
pub const HEADER_BYTES: u64 = 24;

/// Valor de un KV. `Array` lleva el tipo de elemento aparte para poder
/// fabricar tipos inválidos.
#[derive(Debug, Clone)]
pub enum TestValue {
    U8(u8),
    I8(i8),
    U16(u16),
    I16(i16),
    U32(u32),
    I32(i32),
    F32(f32),
    Bool(bool),
    Str(String),
    Array(u32, Vec<TestValue>),
    U64(u64),
    I64(i64),
    F64(f64),
    /// Etiqueta de tipo sin payload, para fabricar tipos inexistentes.
    Untyped(u32),
}

pub struct GgufBuilder {
    magic: [u8; 4],
    version: u32,
    declared_kv_count: Option<u64>,
    declared_tensor_count: Option<u64>,
    big_endian: bool,
    kvs: Vec<(String, TestValue)>,
    tensors: Vec<TestTensor>,
    data_len: usize,
    alignment: usize,
}

struct TestTensor {
    name: String,
    dims: Vec<u64>,
    ggml_type: u32,
    offset: u64,
}

impl GgufBuilder {
    pub fn v2() -> Self {
        Self::with_version(2)
    }

    pub fn v3() -> Self {
        Self::with_version(3)
    }

    fn with_version(version: u32) -> Self {
        Self {
            magic: *MAGIC,
            version,
            declared_kv_count: None,
            declared_tensor_count: None,
            big_endian: false,
            kvs: Vec::new(),
            tensors: Vec::new(),
            data_len: 0,
            alignment: DEFAULT_ALIGNMENT,
        }
    }

    pub fn magic(mut self, magic: [u8; 4]) -> Self {
        self.magic = magic;
        self
    }

    pub fn version(mut self, version: u32) -> Self {
        self.version = version;
        self
    }

    /// Contador de KV que se escribe en la cabecera aunque no coincida con los reales.
    pub fn declared_kv_count(mut self, count: u64) -> Self {
        self.declared_kv_count = Some(count);
        self
    }

    /// Contador de tensores que se escribe en la cabecera aunque no coincida con los reales.
    pub fn declared_tensor_count(mut self, count: u64) -> Self {
        self.declared_tensor_count = Some(count);
        self
    }

    pub fn big_endian(mut self) -> Self {
        self.big_endian = true;
        self
    }

    pub fn kv(mut self, key: &str, value: TestValue) -> Self {
        self.kvs.push((key.to_string(), value));
        self
    }

    pub fn tensor(self, name: &str, dims: &[u64]) -> Self {
        self.tensor_with(name, dims, UNKNOWN_GGML_TYPE, 0)
    }

    pub fn tensor_with(mut self, name: &str, dims: &[u64], ggml_type: u32, offset: u64) -> Self {
        self.tensors.push(TestTensor {
            name: name.to_string(),
            dims: dims.to_vec(),
            ggml_type,
            offset,
        });
        self
    }

    /// Bytes de datos de tensor tras las infos y su relleno de alineación.
    pub fn tensor_data(mut self, len: usize) -> Self {
        self.data_len = len;
        self
    }

    /// Alineación del relleno; no escribe el KV `general.alignment`, para que
    /// los tests puedan fabricar discrepancias entre ambos.
    pub fn data_alignment(mut self, alignment: usize) -> Self {
        self.alignment = alignment;
        self
    }

    pub fn build(&self) -> Vec<u8> {
        let mut out = Writer::new(self.big_endian);
        out.bytes.extend_from_slice(&self.magic);
        out.u32(self.version);
        out.u64(
            self.declared_tensor_count
                .unwrap_or(self.tensors.len() as u64),
        );
        out.u64(self.declared_kv_count.unwrap_or(self.kvs.len() as u64));
        for (key, value) in &self.kvs {
            out.string(key);
            out.u32(type_tag(value));
            out.value(value);
        }
        for tensor in &self.tensors {
            out.string(&tensor.name);
            out.u32(tensor.dims.len() as u32);
            tensor.dims.iter().for_each(|dim| out.u64(*dim));
            out.u32(tensor.ggml_type);
            out.u64(tensor.offset);
        }
        if !self.tensors.is_empty() || self.data_len > 0 {
            let padded = out.bytes.len().next_multiple_of(self.alignment);
            out.bytes.resize(padded + self.data_len, 0);
        }
        out.bytes
    }
}

/// Un KV de cada tipo escalar.
pub(crate) fn all_scalars(builder: GgufBuilder) -> GgufBuilder {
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

/// Array de `count` strings.
pub(crate) fn tokens(count: usize) -> TestValue {
    let items = (0..count)
        .map(|i| TestValue::Str(format!("tok{i}")))
        .collect();
    TestValue::Array(8, items)
}

/// Array de `u32` envuelto en `depth - 1` arrays más.
pub(crate) fn nested(depth: usize) -> TestValue {
    (1..depth).fold(TestValue::Array(4, vec![TestValue::U32(1)]), |inner, _| {
        TestValue::Array(9, vec![inner])
    })
}

fn type_tag(value: &TestValue) -> u32 {
    match value {
        TestValue::U8(_) => 0,
        TestValue::I8(_) => 1,
        TestValue::U16(_) => 2,
        TestValue::I16(_) => 3,
        TestValue::U32(_) => 4,
        TestValue::I32(_) => 5,
        TestValue::F32(_) => 6,
        TestValue::Bool(_) => 7,
        TestValue::Str(_) => 8,
        TestValue::Array(..) => 9,
        TestValue::U64(_) => 10,
        TestValue::I64(_) => 11,
        TestValue::F64(_) => 12,
        TestValue::Untyped(tag) => *tag,
    }
}

struct Writer {
    bytes: Vec<u8>,
    big_endian: bool,
}

impl Writer {
    fn new(big_endian: bool) -> Self {
        Self {
            bytes: Vec::new(),
            big_endian,
        }
    }

    fn scalar<const N: usize>(&mut self, little: [u8; N], big: [u8; N]) {
        let bytes = if self.big_endian { big } else { little };
        self.bytes.extend_from_slice(&bytes);
    }

    fn u32(&mut self, value: u32) {
        self.scalar(value.to_le_bytes(), value.to_be_bytes());
    }

    fn u64(&mut self, value: u64) {
        self.scalar(value.to_le_bytes(), value.to_be_bytes());
    }

    fn string(&mut self, value: &str) {
        self.u64(value.len() as u64);
        self.bytes.extend_from_slice(value.as_bytes());
    }

    fn value(&mut self, value: &TestValue) {
        match value {
            TestValue::U8(v) => self.bytes.push(*v),
            TestValue::I8(v) => self.bytes.push(*v as u8),
            TestValue::U16(v) => self.scalar(v.to_le_bytes(), v.to_be_bytes()),
            TestValue::I16(v) => self.scalar(v.to_le_bytes(), v.to_be_bytes()),
            TestValue::U32(v) => self.u32(*v),
            TestValue::I32(v) => self.scalar(v.to_le_bytes(), v.to_be_bytes()),
            TestValue::F32(v) => self.scalar(v.to_le_bytes(), v.to_be_bytes()),
            TestValue::Bool(v) => self.bytes.push(u8::from(*v)),
            TestValue::Str(v) => self.string(v),
            TestValue::U64(v) => self.u64(*v),
            TestValue::I64(v) => self.scalar(v.to_le_bytes(), v.to_be_bytes()),
            TestValue::F64(v) => self.scalar(v.to_le_bytes(), v.to_be_bytes()),
            TestValue::Untyped(_) => {}
            TestValue::Array(element_type, items) => {
                self.u32(*element_type);
                self.u64(items.len() as u64);
                items.iter().for_each(|item| self.value(item));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builder_genera_cabecera_v3() {
        let bytes = GgufBuilder::v3().build();
        let mut expected = b"GGUF".to_vec();
        expected.extend_from_slice(&3u32.to_le_bytes());
        expected.extend_from_slice(&0u64.to_le_bytes());
        expected.extend_from_slice(&0u64.to_le_bytes());
        assert_eq!(bytes, expected);
    }
}
