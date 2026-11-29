//! Decodificador incremental de Server-Sent Events.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseEvent {
    pub data: String,
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum SseError {
    #[error("el stream contiene una línea que no es UTF-8 válido")]
    InvalidUtf8,
    #[error("el stream terminó con un evento sin cerrar")]
    IncompleteEvent,
}

#[derive(Debug, Default)]
pub struct SseDecoder {
    buffer: Vec<u8>,
    data_lines: Vec<String>,
    // Un `\r` al final de un trozo cierra la línea, pero el `\n` que lo siga
    // pertenece a ese mismo final de línea y hay que descartarlo.
    skip_leading_lf: bool,
}

impl SseDecoder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn push(&mut self, bytes: &[u8]) -> Result<Vec<SseEvent>, SseError> {
        self.buffer.extend_from_slice(bytes);
        let mut events = Vec::new();
        while let Some(line) = self.take_line() {
            let line = String::from_utf8(line).map_err(|_| SseError::InvalidUtf8)?;
            if let Some(event) = self.process_line(&line) {
                events.push(event);
            }
        }
        Ok(events)
    }

    pub fn finish(self) -> Result<(), SseError> {
        if self.buffer.is_empty() && self.data_lines.is_empty() {
            Ok(())
        } else {
            Err(SseError::IncompleteEvent)
        }
    }

    fn take_line(&mut self) -> Option<Vec<u8>> {
        if self.skip_leading_lf && !self.buffer.is_empty() {
            self.skip_leading_lf = false;
            if self.buffer[0] == b'\n' {
                self.buffer.remove(0);
            }
        }
        let end = self
            .buffer
            .iter()
            .position(|b| matches!(b, b'\n' | b'\r'))?;
        let terminator = self.buffer[end];
        let consumed = match (terminator, self.buffer.get(end + 1)) {
            (b'\r', Some(b'\n')) => end + 2,
            (b'\r', None) => {
                self.skip_leading_lf = true;
                end + 1
            }
            _ => end + 1,
        };
        let line = self.buffer[..end].to_vec();
        self.buffer.drain(..consumed);
        Some(line)
    }

    fn process_line(&mut self, line: &str) -> Option<SseEvent> {
        if line.is_empty() {
            return self.dispatch();
        }
        let (field, value) = line.split_once(':').unwrap_or((line, ""));
        if field == "data" {
            self.data_lines
                .push(value.strip_prefix(' ').unwrap_or(value).to_owned());
        }
        None
    }

    fn dispatch(&mut self) -> Option<SseEvent> {
        if self.data_lines.is_empty() {
            return None;
        }
        let data = self.data_lines.join("\n");
        self.data_lines.clear();
        Some(SseEvent { data })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const REFERENCE: &[u8] =
        b"data: {\"d\":\"a\"}\n\ndata: {\"d\":\"b\"}\n\ndata: {\"d\":\"c\"}\n\ndata: [DONE]\n\n";

    const REFERENCE_CRLF: &[u8] = b"data: a\r\ndata: b\r\n\r\ndata: [DONE]\r\n\r\n";

    fn decode_all(chunks: &[&[u8]]) -> Result<Vec<String>, SseError> {
        let mut decoder = SseDecoder::new();
        let mut out = Vec::new();
        for chunk in chunks {
            out.extend(decoder.push(chunk)?.into_iter().map(|e| e.data));
        }
        decoder.finish()?;
        Ok(out)
    }

    fn strings(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn un_evento_en_un_trozo() {
        let got = decode_all(&[b"data: {\"a\":1}\n\n"]).unwrap();
        assert_eq!(got, strings(&["{\"a\":1}"]));
    }

    #[test]
    fn dos_eventos_en_un_trozo() {
        let got = decode_all(&[b"data: a\n\ndata: b\n\n"]).unwrap();
        assert_eq!(got, strings(&["a", "b"]));
    }

    #[test]
    fn evento_partido_byte_a_byte() {
        let whole = decode_all(&[REFERENCE]).unwrap();
        let chunks: Vec<&[u8]> = REFERENCE.chunks(1).collect();
        assert_eq!(decode_all(&chunks).unwrap(), whole);
        assert_eq!(whole.len(), 4);
    }

    #[test]
    fn partido_en_cada_posicion() {
        let whole = decode_all(&[REFERENCE]).unwrap();
        for i in 0..REFERENCE.len() {
            let got = decode_all(&[&REFERENCE[..i], &REFERENCE[i..]]).unwrap();
            assert_eq!(got, whole, "corte en {i}");
        }
    }

    #[test]
    fn utf8_multibyte_partido() {
        let input = "data: 🦙ñ\n\n".as_bytes();
        let llama_start = 6;
        for i in llama_start..=llama_start + 4 {
            let got = decode_all(&[&input[..i], &input[i..]]).unwrap();
            assert_eq!(got, strings(&["🦙ñ"]), "corte en {i}");
        }
    }

    #[test]
    fn finales_de_linea_crlf() {
        assert_eq!(decode_all(&[b"data: a\r\n\r\n"]).unwrap(), strings(&["a"]));
    }

    #[test]
    fn crlf_partido_entre_cr_y_lf() {
        let got = decode_all(&[b"data: a\r", b"\n\r\n"]).unwrap();
        assert_eq!(got, strings(&["a"]));
    }

    #[test]
    fn cr_final_de_trozo_descarta_el_lf_siguiente() {
        let got = decode_all(&[b"data: a\r", b"\ndata: b\r\n\r\n"]).unwrap();
        assert_eq!(got, strings(&["a\nb"]));
    }

    #[test]
    fn evento_crlf_partido_byte_a_byte() {
        let whole = decode_all(&[REFERENCE_CRLF]).unwrap();
        let chunks: Vec<&[u8]> = REFERENCE_CRLF.chunks(1).collect();
        assert_eq!(decode_all(&chunks).unwrap(), whole);
        assert_eq!(whole, strings(&["a\nb", "[DONE]"]));
    }

    #[test]
    fn crlf_partido_en_cada_posicion() {
        let whole = decode_all(&[REFERENCE_CRLF]).unwrap();
        for i in 0..REFERENCE_CRLF.len() {
            let got = decode_all(&[&REFERENCE_CRLF[..i], &REFERENCE_CRLF[i..]]).unwrap();
            assert_eq!(got, whole, "corte en {i}");
        }
    }

    #[test]
    fn finales_de_linea_solo_cr() {
        assert_eq!(decode_all(&[b"data: a\r\r"]).unwrap(), strings(&["a"]));
    }

    #[test]
    fn comentarios_ignorados() {
        let got = decode_all(&[b": ping\n\ndata: a\n\n"]).unwrap();
        assert_eq!(got, strings(&["a"]));
    }

    #[test]
    fn data_multilinea_se_une() {
        assert_eq!(
            decode_all(&[b"data: a\ndata: b\n\n"]).unwrap(),
            strings(&["a\nb"])
        );
    }

    #[test]
    fn data_sin_espacio() {
        assert_eq!(decode_all(&[b"data:a\n\n"]).unwrap(), strings(&["a"]));
    }

    #[test]
    fn otros_campos_ignorados() {
        let got = decode_all(&[b"event: x\nid: 1\nretry: 5\ndata: a\n\n"]).unwrap();
        assert_eq!(got, strings(&["a"]));
    }

    #[test]
    fn linea_en_blanco_sin_data_no_emite() {
        assert!(decode_all(&[b"\n\n"]).unwrap().is_empty());
    }

    #[test]
    fn utf8_invalido_es_error() {
        let mut decoder = SseDecoder::new();
        assert_eq!(decoder.push(b"data: \xff\n\n"), Err(SseError::InvalidUtf8));
    }

    #[test]
    fn finish_con_evento_pendiente_es_error() {
        let mut decoder = SseDecoder::new();
        decoder.push(b"data: a\n").unwrap();
        assert_eq!(decoder.finish(), Err(SseError::IncompleteEvent));
    }

    #[test]
    fn finish_limpio_es_ok() {
        let mut decoder = SseDecoder::new();
        decoder.push(b"data: a\n\n").unwrap();
        assert_eq!(decoder.finish(), Ok(()));
    }
}
