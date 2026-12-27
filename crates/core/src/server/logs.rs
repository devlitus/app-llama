//! Búfer circular de líneas de log del servidor, acotado en número y tamaño.
use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

pub const DEFAULT_CAPACITY: usize = 2000;
pub const DEFAULT_MAX_LINE_BYTES: usize = 4096;

const ELLIPSIS: &str = "…";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Stream {
    Stdout,
    Stderr,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LogLine {
    pub seq: u64,
    pub stream: Stream,
    pub text: String,
}

#[derive(Debug)]
pub struct LogBuffer {
    lines: VecDeque<LogLine>,
    capacity: usize,
    max_line_bytes: usize,
    next_seq: u64,
    dropped: u64,
}

impl LogBuffer {
    /// Los valores degenerados se elevan al mínimo en lugar de rechazarse:
    /// `capacity` a 1 (siempre se conserva la última línea) y `max_line_bytes`
    /// a los bytes de la elipsis, que es lo mínimo que ocupa una línea truncada.
    pub fn new(capacity: usize, max_line_bytes: usize) -> Self {
        Self {
            lines: VecDeque::new(),
            capacity: capacity.max(1),
            max_line_bytes: max_line_bytes.max(ELLIPSIS.len()),
            next_seq: 0,
            dropped: 0,
        }
    }

    pub fn push(&mut self, stream: Stream, text: String) -> LogLine {
        let line = LogLine {
            seq: self.next_seq,
            stream,
            text: truncate_at_char_boundary(text, self.max_line_bytes),
        };
        self.next_seq += 1;
        self.lines.push_back(line.clone());
        while self.lines.len() > self.capacity {
            self.lines.pop_front();
            self.dropped += 1;
        }
        line
    }

    pub fn snapshot(&self) -> Vec<LogLine> {
        self.lines.iter().cloned().collect()
    }

    pub fn tail(&self, n: usize) -> Vec<LogLine> {
        let skip = self.lines.len().saturating_sub(n);
        self.lines.iter().skip(skip).cloned().collect()
    }

    pub fn dropped(&self) -> u64 {
        self.dropped
    }

    /// Vacía el búfer pero conserva la secuencia, para que el frontend no
    /// confunda líneas nuevas con otras ya vistas.
    pub fn clear(&mut self) {
        self.lines.clear();
        self.dropped = 0;
    }
}

/// Recorta a `max_bytes` en total (incluida la elipsis) sin partir un carácter.
fn truncate_at_char_boundary(mut text: String, max_bytes: usize) -> String {
    if text.len() <= max_bytes {
        return text;
    }
    let mut end = max_bytes.saturating_sub(ELLIPSIS.len());
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text.truncate(end);
    text.push_str(ELLIPSIS);
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(lines: &[LogLine]) -> Vec<&str> {
        lines.iter().map(|l| l.text.as_str()).collect()
    }

    fn seqs(lines: &[LogLine]) -> Vec<u64> {
        lines.iter().map(|l| l.seq).collect()
    }

    fn filled(count: usize, capacity: usize) -> LogBuffer {
        let mut buffer = LogBuffer::new(capacity, DEFAULT_MAX_LINE_BYTES);
        for i in 0..count {
            buffer.push(Stream::Stdout, format!("línea {i}"));
        }
        buffer
    }

    #[test]
    fn conserva_orden_de_insercion() {
        let buffer = filled(3, 10);
        let lines = buffer.snapshot();
        assert_eq!(texts(&lines), ["línea 0", "línea 1", "línea 2"]);
        assert_eq!(seqs(&lines), [0, 1, 2]);
    }

    #[test]
    fn descarta_las_mas_antiguas() {
        let buffer = filled(2500, DEFAULT_CAPACITY);
        let lines = buffer.snapshot();
        assert_eq!(lines.len(), 2000);
        assert_eq!(lines[0].seq, 500);
        assert_eq!(lines[0].text, "línea 500");
        assert_eq!(buffer.dropped(), 500);
    }

    #[test]
    fn capacidad_exacta_no_descarta() {
        let buffer = filled(3, 3);
        assert_eq!(buffer.snapshot().len(), 3);
        assert_eq!(buffer.dropped(), 0);
    }

    #[test]
    fn trunca_linea_larga() {
        let mut buffer = LogBuffer::new(10, 4096);
        let line = buffer.push(Stream::Stdout, "a".repeat(5000));
        assert_eq!(line.text.len(), 4096);
        assert_eq!(line.text, format!("{}…", "a".repeat(4093)));
        assert_eq!(buffer.snapshot()[0], line);
    }

    #[test]
    fn trunca_sin_partir_utf8() {
        let mut buffer = LogBuffer::new(10, 11);
        let line = buffer.push(Stream::Stdout, "é".repeat(20));
        assert_eq!(line.text, "éééé…");
        assert!(line.text.len() <= 11);
    }

    #[test]
    fn trunca_retrocede_a_limite_de_caracter() {
        let mut buffer = LogBuffer::new(10, 10);
        let line = buffer.push(Stream::Stdout, "é".repeat(20));
        assert_eq!(line.text, "ééé…");
        assert!(line.text.len() <= 10);
    }

    #[test]
    fn linea_que_cabe_no_se_trunca() {
        let mut buffer = LogBuffer::new(10, 5);
        let line = buffer.push(Stream::Stdout, "abcde".to_string());
        assert_eq!(line.text, "abcde");
    }

    #[test]
    fn linea_vacia_se_guarda() {
        let mut buffer = LogBuffer::new(10, 100);
        buffer.push(Stream::Stdout, String::new());
        let lines = buffer.snapshot();
        assert_eq!(texts(&lines), [""]);
    }

    #[test]
    fn tail_devuelve_las_ultimas() {
        let buffer = filled(30, 100);
        let tail = buffer.tail(20);
        assert_eq!(seqs(&tail), (10..30).collect::<Vec<u64>>());
    }

    #[test]
    fn tail_con_menos_lineas() {
        let buffer = filled(5, 100);
        assert_eq!(seqs(&buffer.tail(20)), [0, 1, 2, 3, 4]);
    }

    #[test]
    fn clear_mantiene_la_secuencia() {
        let mut buffer = filled(3, 100);
        buffer.clear();
        buffer.push(Stream::Stdout, "nueva".to_string());
        let lines = buffer.snapshot();
        assert_eq!(texts(&lines), ["nueva"]);
        assert_eq!(seqs(&lines), [3]);
        assert_eq!(buffer.dropped(), 0);
    }

    #[test]
    fn capacidad_cero_guarda_la_ultima() {
        let mut buffer = LogBuffer::new(0, 100);
        buffer.push(Stream::Stdout, "a".to_string());
        assert_eq!(texts(&buffer.snapshot()), ["a"]);
        assert_eq!(buffer.dropped(), 0);
        buffer.push(Stream::Stdout, "b".to_string());
        assert_eq!(texts(&buffer.snapshot()), ["b"]);
        assert_eq!(buffer.dropped(), 1);
    }

    #[test]
    fn maximo_menor_que_la_elipsis_se_eleva() {
        let mut buffer = LogBuffer::new(10, 1);
        let long = buffer.push(Stream::Stdout, "abcdef".to_string());
        assert_eq!(long.text, "…");
        assert_eq!(long.text.len(), 3);
        let short = buffer.push(Stream::Stdout, "ab".to_string());
        assert_eq!(short.text, "ab");
    }

    #[test]
    fn maximo_de_tres_bytes() {
        let mut buffer = LogBuffer::new(10, 3);
        let line = buffer.push(Stream::Stdout, "abcd".to_string());
        assert_eq!(line.text, "…");
    }

    #[test]
    fn distingue_streams() {
        let mut buffer = LogBuffer::new(10, 100);
        buffer.push(Stream::Stdout, "a".to_string());
        buffer.push(Stream::Stderr, "b".to_string());
        let streams: Vec<Stream> = buffer.snapshot().iter().map(|l| l.stream).collect();
        assert_eq!(streams, [Stream::Stdout, Stream::Stderr]);
    }
}
