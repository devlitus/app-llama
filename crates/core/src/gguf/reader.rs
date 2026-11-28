//! Lector binario acotado: comprueba antes de cada lectura o salto que los
//! bytes pedidos caben en lo que queda del fichero.

use std::io::{Read, Seek, SeekFrom};

use super::error::GgufError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Endian {
    Little,
    Big,
}

pub struct ByteReader<R: Read + Seek> {
    inner: R,
    endian: Endian,
    position: u64,
    length: u64,
}

macro_rules! read_number {
    ($name:ident, $ty:ty) => {
        pub fn $name(&mut self) -> Result<$ty, GgufError> {
            let bytes = self.read_array()?;
            Ok(match self.endian {
                Endian::Little => <$ty>::from_le_bytes(bytes),
                Endian::Big => <$ty>::from_be_bytes(bytes),
            })
        }
    };
}

impl<R: Read + Seek> ByteReader<R> {
    /// Mide el fichero y se coloca al principio.
    pub fn new(mut inner: R, endian: Endian) -> Result<Self, GgufError> {
        let length = inner.seek(SeekFrom::End(0))?;
        inner.seek(SeekFrom::Start(0))?;
        Ok(Self {
            inner,
            endian,
            position: 0,
            length,
        })
    }

    pub fn set_endian(&mut self, endian: Endian) {
        self.endian = endian;
    }

    pub fn position(&self) -> u64 {
        self.position
    }

    pub fn remaining(&self) -> u64 {
        self.length - self.position
    }

    pub fn ensure_available(&self, needed: u64) -> Result<(), GgufError> {
        if needed > self.remaining() {
            return Err(GgufError::Truncated {
                offset: self.position,
                needed,
            });
        }
        Ok(())
    }

    pub fn skip(&mut self, count: u64) -> Result<(), GgufError> {
        self.ensure_available(count)?;
        let delta = i64::try_from(count)
            .map_err(|_| GgufError::Corrupt("salto fuera de rango".to_string()))?;
        self.inner.seek_relative(delta)?;
        self.position += count;
        Ok(())
    }

    fn read_array<const N: usize>(&mut self) -> Result<[u8; N], GgufError> {
        self.ensure_available(N as u64)?;
        let mut bytes = [0u8; N];
        self.inner.read_exact(&mut bytes)?;
        self.position += N as u64;
        Ok(bytes)
    }

    read_number!(read_u16, u16);
    read_number!(read_u32, u32);
    read_number!(read_u64, u64);
    read_number!(read_i16, i16);
    read_number!(read_i32, i32);
    read_number!(read_i64, i64);
    read_number!(read_f32, f32);
    read_number!(read_f64, f64);

    pub fn read_u8(&mut self) -> Result<u8, GgufError> {
        Ok(self.read_array::<1>()?[0])
    }

    pub fn read_i8(&mut self) -> Result<i8, GgufError> {
        Ok(i8::from_le_bytes(self.read_array()?))
    }

    pub fn read_bool(&mut self) -> Result<bool, GgufError> {
        match self.read_u8()? {
            0 => Ok(false),
            1 => Ok(true),
            other => Err(GgufError::Corrupt(format!("booleano inválido: {other}"))),
        }
    }

    /// Longitud (u64) y bytes UTF-8. La longitud se valida contra `max_len` y
    /// contra lo que queda antes de reservar memoria.
    pub fn read_string(&mut self, max_len: u64) -> Result<String, GgufError> {
        let length = self.read_u64()?;
        if length > max_len {
            return Err(GgufError::Corrupt(format!(
                "cadena de {length} bytes (máximo {max_len})"
            )));
        }
        self.ensure_available(length)?;
        let mut bytes = vec![0u8; length as usize];
        self.inner.read_exact(&mut bytes)?;
        self.position += length;
        String::from_utf8(bytes)
            .map_err(|_| GgufError::Corrupt("cadena que no es UTF-8".to_string()))
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;

    fn reader(bytes: &[u8], endian: Endian) -> ByteReader<Cursor<Vec<u8>>> {
        ByteReader::new(Cursor::new(bytes.to_vec()), endian).expect("lector")
    }

    fn string_bytes(length: u64, body: &[u8]) -> Vec<u8> {
        let mut bytes = length.to_le_bytes().to_vec();
        bytes.extend_from_slice(body);
        bytes
    }

    #[test]
    fn lee_enteros_little_endian() {
        let mut r = reader(&[1, 0, 0, 0], Endian::Little);
        assert_eq!(r.read_u32().unwrap(), 1);
    }

    #[test]
    fn lee_enteros_big_endian() {
        let mut r = reader(&[0, 0, 0, 1], Endian::Big);
        assert_eq!(r.read_u32().unwrap(), 1);
    }

    #[test]
    fn lee_string_valido() {
        let mut r = reader(&string_bytes(5, b"hello"), Endian::Little);
        assert_eq!(r.read_string(64).unwrap(), "hello");
    }

    #[test]
    fn string_mas_largo_que_el_resto_es_truncated() {
        let mut r = reader(&string_bytes(100, b"abc"), Endian::Little);
        assert!(matches!(
            r.read_string(1 << 20),
            Err(GgufError::Truncated { needed: 100, .. })
        ));
    }

    #[test]
    fn string_con_longitud_enorme_es_truncated_sin_reservar() {
        let mut r = reader(&string_bytes(u64::MAX, b"abc"), Endian::Little);
        assert!(matches!(
            r.read_string(u64::MAX),
            Err(GgufError::Truncated { .. })
        ));
    }

    #[test]
    fn string_supera_maximo_es_corrupt() {
        let mut r = reader(&string_bytes(20, &[b'a'; 20]), Endian::Little);
        assert!(matches!(r.read_string(10), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn string_utf8_invalido_es_corrupt() {
        let mut r = reader(&string_bytes(2, &[0xFF, 0xFE]), Endian::Little);
        assert!(matches!(r.read_string(64), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn bool_fuera_de_rango_es_corrupt() {
        let mut r = reader(&[2], Endian::Little);
        assert!(matches!(r.read_bool(), Err(GgufError::Corrupt(_))));
    }

    #[test]
    fn bool_valido() {
        let mut r = reader(&[0, 1], Endian::Little);
        assert!(!r.read_bool().unwrap());
        assert!(r.read_bool().unwrap());
    }

    #[test]
    fn skip_mas_alla_del_final_es_truncated() {
        let mut r = reader(&[0; 4], Endian::Little);
        assert!(matches!(r.skip(10), Err(GgufError::Truncated { .. })));
        assert_eq!(r.position(), 0);
    }

    #[test]
    fn lectura_en_fichero_vacio_es_truncated() {
        let mut r = reader(&[], Endian::Little);
        assert!(matches!(
            r.read_u32(),
            Err(GgufError::Truncated {
                offset: 0,
                needed: 4
            })
        ));
    }
}
