//! Lógica pura de `Range`/`Content-Range` y clasificación de respuestas.
//! Las cabeceras vienen de un servidor externo (la CDN): se parsean de forma
//! estricta y nunca provocan un `panic`.

use super::model::FailureKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ContentRange {
    pub start: u64,
    pub end: u64,
    pub total: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("cabecera Content-Range no válida")]
pub struct InvalidContentRange;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResponseInfo<'a> {
    pub status: u16,
    pub content_range: Option<&'a str>,
    pub content_length: Option<u64>,
    pub from_hf_origin: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ResponseAction {
    Append,
    RestartFromZero,
    AlreadyComplete,
    Fail(FailureKind),
    Retry,
}

pub fn range_header(offset: u64) -> Option<String> {
    (offset > 0).then(|| format!("bytes={offset}-"))
}

/// Acepta solo `bytes <inicio>-<fin>/<total|*>` con dígitos ASCII, sin
/// espacios ni signos, `inicio <= fin` y, si hay total, `fin < total`.
pub fn parse_content_range(value: &str) -> Result<ContentRange, InvalidContentRange> {
    let spec = strip_bytes_unit(value, "").ok_or(InvalidContentRange)?;
    let (span, total) = spec.split_once('/').ok_or(InvalidContentRange)?;
    let (start, end) = span.split_once('-').ok_or(InvalidContentRange)?;
    let start = parse_digits(start)?;
    let end = parse_digits(end)?;
    let total = match total {
        "*" => None,
        digits => Some(parse_digits(digits)?),
    };
    let coherent = start <= end && total.is_none_or(|total| end < total);
    coherent
        .then_some(ContentRange { start, end, total })
        .ok_or(InvalidContentRange)
}

/// Quita la unidad `bytes ` (sin distinguir mayúsculas, RFC 9110) y luego
/// `rest_prefix`. `get` evita el pánico si el corte cae dentro de un carácter
/// multibyte.
fn strip_bytes_unit<'a>(value: &'a str, rest_prefix: &str) -> Option<&'a str> {
    const UNIT: &str = "bytes ";
    let unit = value.get(..UNIT.len())?;
    unit.eq_ignore_ascii_case(UNIT)
        .then(|| value[UNIT.len()..].strip_prefix(rest_prefix))
        .flatten()
}

fn parse_digits(text: &str) -> Result<u64, InvalidContentRange> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(InvalidContentRange);
    }
    text.parse().map_err(|_| InvalidContentRange)
}

/// Acepta solo `bytes */<total>` (cuerpo de un `416`), con dígitos ASCII.
pub fn parse_unsatisfied_range(value: &str) -> Option<u64> {
    parse_digits(strip_bytes_unit(value, "*/")?).ok()
}

fn size_mismatch(expected: u64, actual: u64) -> ResponseAction {
    ResponseAction::Fail(FailureKind::SizeMismatch { expected, actual })
}

pub fn classify(info: ResponseInfo<'_>, offset: u64, expected: u64) -> ResponseAction {
    match info.status {
        200 if offset > 0 => ResponseAction::RestartFromZero,
        // Es seguro comparar `Content-Length` porque `reqwest` no tiene activada
        // la descompresión (features `json` y `stream`): si se activa
        // (`gzip`, `brotli`…), `Content-Length` mide el cuerpo comprimido y esta
        // regla daría `SizeMismatch` falsos; hay que revisarla.
        200 => match info.content_length {
            Some(length) if length != expected => size_mismatch(expected, length),
            _ => ResponseAction::Append,
        },
        206 => classify_partial(info.content_range, offset, expected),
        416 => classify_unsatisfied(info.content_range, offset, expected),
        401 if info.from_hf_origin => ResponseAction::Fail(FailureKind::Unauthorized),
        403 if info.from_hf_origin => ResponseAction::Fail(FailureKind::Gated),
        // Fuera del origen de HF es la firma caducada de la CDN: el siguiente
        // intento vuelve a pedir `/resolve/` y obtiene una URL nueva.
        401 | 403 | 408 | 429 | 500..=599 => ResponseAction::Retry,
        404 => ResponseAction::Fail(FailureKind::NotFound),
        // Estados no previstos (400, 410, 3xx sin redirección…): repetir la
        // petición daría la misma respuesta, así que no se reintentan.
        status => ResponseAction::Fail(FailureKind::UnexpectedStatus { status }),
    }
}

fn classify_unsatisfied(content_range: Option<&str>, offset: u64, expected: u64) -> ResponseAction {
    // El tamaño anunciado manda sobre el `.part`: si el fichero del servidor
    // es otro, los bytes previos no sirven aunque coincidan con `expected`.
    if let Some(total) = content_range.and_then(parse_unsatisfied_range)
        && total != expected
    {
        return size_mismatch(expected, total);
    }
    if offset == expected {
        return ResponseAction::AlreadyComplete;
    }
    // Con offset 0 no se envía `Range`: reiniciar desde cero repetiría la
    // misma petición y el 416 se encadenaría sin fin.
    if offset == 0 {
        return ResponseAction::Fail(FailureKind::UnexpectedContentRange);
    }
    ResponseAction::RestartFromZero
}

fn classify_partial(content_range: Option<&str>, offset: u64, expected: u64) -> ResponseAction {
    let range = content_range.and_then(|value| parse_content_range(value).ok());
    let Some(ContentRange {
        start,
        total: Some(total),
        ..
    }) = range
    else {
        return ResponseAction::Fail(FailureKind::UnexpectedContentRange);
    };
    if start != offset {
        return ResponseAction::Fail(FailureKind::UnexpectedContentRange);
    }
    if total != expected {
        return size_mismatch(expected, total);
    }
    ResponseAction::Append
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info(status: u16, content_range: Option<&str>, from_hf_origin: bool) -> ResponseInfo<'_> {
        ResponseInfo {
            status,
            content_range,
            content_length: None,
            from_hf_origin,
        }
    }

    fn info_200(content_length: Option<u64>) -> ResponseInfo<'static> {
        ResponseInfo {
            content_length,
            ..info(200, None, true)
        }
    }

    const MIB: u64 = 1024 * 1024;

    #[test]
    fn classify_200_content_length_distinto() {
        let action = classify(info_200(Some(900)), 0, 1000);
        assert_eq!(action, size_mismatch(1000, 900));
    }

    #[test]
    fn classify_200_content_length_mayor() {
        let action = classify(info_200(Some(1200)), 0, 1000);
        assert_eq!(action, size_mismatch(1000, 1200));
    }

    #[test]
    fn classify_200_content_length_igual() {
        let action = classify(info_200(Some(1000)), 0, 1000);
        assert_eq!(action, ResponseAction::Append);
    }

    #[test]
    fn classify_200_sin_content_length() {
        let action = classify(info_200(None), 0, 1000);
        assert_eq!(action, ResponseAction::Append);
    }

    #[test]
    fn classify_200_offset_mayor_ignora_content_length() {
        let action = classify(info_200(Some(900)), 500, 1000);
        assert_eq!(action, ResponseAction::RestartFromZero);
    }

    #[test]
    fn classify_416_total_distinto() {
        let action = classify(info(416, Some("bytes */2000"), true), 500, 1000);
        assert_eq!(action, size_mismatch(1000, 2000));
    }

    #[test]
    fn classify_416_total_distinto_part_completo() {
        let action = classify(info(416, Some("bytes */2000"), true), 1000, 1000);
        assert_eq!(action, size_mismatch(1000, 2000));
    }

    #[test]
    fn classify_416_total_distinto_offset_cero() {
        let action = classify(info(416, Some("bytes */900"), true), 0, 1000);
        assert_eq!(action, size_mismatch(1000, 900));
    }

    #[test]
    fn classify_416_total_igual_reinicia() {
        let action = classify(info(416, Some("bytes */1000"), true), 500, 1000);
        assert_eq!(action, ResponseAction::RestartFromZero);
    }

    #[test]
    fn classify_416_total_invalido_se_ignora() {
        let action = classify(info(416, Some("bytes */abc"), true), 500, 1000);
        assert_eq!(action, ResponseAction::RestartFromZero);
    }

    #[test]
    fn unsatisfied_range_valido() {
        assert_eq!(parse_unsatisfied_range("bytes */1234"), Some(1234));
    }

    #[test]
    fn unsatisfied_range_invalido() {
        for value in [
            "bytes */",
            "bytes */-1",
            "bytes * /5",
            "bytes 0-1/5",
            "bytes */99999999999999999999",
            "",
        ] {
            assert_eq!(parse_unsatisfied_range(value), None, "{value:?}");
        }
    }

    #[test]
    fn unsatisfied_range_sin_distinguir_mayusculas() {
        assert_eq!(parse_unsatisfied_range("BYTES */5"), Some(5));
        assert_eq!(parse_unsatisfied_range("Bytes */1234"), Some(1234));
    }

    #[test]
    fn content_range_unidad_sin_distinguir_mayusculas() {
        assert_eq!(
            parse_content_range("BYTES 1-2/3"),
            Ok(ContentRange {
                start: 1,
                end: 2,
                total: Some(3)
            })
        );
        assert_eq!(
            parse_content_range("Bytes 100-199/*"),
            Ok(ContentRange {
                start: 100,
                end: 199,
                total: None
            })
        );
    }

    #[test]
    fn content_range_prefijo_no_ascii_no_paniquea() {
        for value in ["ñytes 1-2/3", "bytes", "bytesX1-2/3", "bytesñ1-2/3"] {
            assert_eq!(
                parse_content_range(value),
                Err(InvalidContentRange),
                "{value:?}"
            );
        }
        for value in ["bÿtes */5", "bytesé*/5"] {
            assert_eq!(parse_unsatisfied_range(value), None, "{value:?}");
        }
    }

    #[test]
    fn range_offset_cero() {
        assert_eq!(range_header(0), None);
    }

    #[test]
    fn range_offset_grande() {
        assert_eq!(
            range_header(60_000_000_000),
            Some("bytes=60000000000-".to_string())
        );
    }

    #[test]
    fn content_range_valido() {
        assert_eq!(
            parse_content_range("bytes 100-199/1000"),
            Ok(ContentRange {
                start: 100,
                end: 199,
                total: Some(1000)
            })
        );
    }

    #[test]
    fn content_range_total_desconocido() {
        assert_eq!(
            parse_content_range("bytes 100-199/*"),
            Ok(ContentRange {
                start: 100,
                end: 199,
                total: None
            })
        );
    }

    #[test]
    fn content_range_malformado() {
        for value in [
            "bytes=100-199/1000",
            "items 1-2/3",
            "",
            "bytes 200-100/1000",
        ] {
            assert_eq!(
                parse_content_range(value),
                Err(InvalidContentRange),
                "{value:?}"
            );
        }
    }

    #[test]
    fn content_range_rechaza_formas_laxas_y_desbordes() {
        for value in [
            "bytes +1-2/3",
            "bytes 1 -2/3",
            "bytes 1-2/3 ",
            " bytes 1-2/3",
            "bytes 1-2",
            "bytes 1-/3",
            "bytes -2/3",
            "bytes 1-2/",
            "bytes 1-2/3/4",
            "bytes 1-2/-3",
            "bytes 0-5/5",
            "bytes 0-5/3",
            "bytes 18446744073709551616-18446744073709551617/*",
            "bytes 0-18446744073709551616/*",
            "bytes 0-1/18446744073709551616",
            "bytes ٣-٤/5",
        ] {
            assert_eq!(
                parse_content_range(value),
                Err(InvalidContentRange),
                "{value:?}"
            );
        }
    }

    #[test]
    fn content_range_acepta_u64_maximo() {
        assert_eq!(
            parse_content_range("bytes 0-18446744073709551614/18446744073709551615"),
            Ok(ContentRange {
                start: 0,
                end: 18_446_744_073_709_551_614,
                total: Some(u64::MAX)
            })
        );
    }

    #[test]
    fn content_range_mas_de_4gb() {
        assert_eq!(
            parse_content_range("bytes 5000000000-64424509439/64424509440"),
            Ok(ContentRange {
                start: 5_000_000_000,
                end: 64_424_509_439,
                total: Some(64_424_509_440)
            })
        );
    }

    #[test]
    fn classify_206_coherente() {
        let action = classify(info(206, Some("bytes 100-999/1000"), true), 100, 1000);
        assert_eq!(action, ResponseAction::Append);
    }

    #[test]
    fn classify_206_inicio_distinto() {
        let action = classify(info(206, Some("bytes 0-999/1000"), true), 100, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::UnexpectedContentRange)
        );
    }

    #[test]
    fn classify_206_total_distinto() {
        let action = classify(info(206, Some("bytes 100-1199/1200"), true), 100, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::SizeMismatch {
                expected: 1000,
                actual: 1200
            })
        );
    }

    #[test]
    fn classify_206_sin_content_range() {
        let action = classify(info(206, None, true), 100, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::UnexpectedContentRange)
        );
    }

    #[test]
    fn classify_206_content_range_malformado() {
        let action = classify(info(206, Some("bytes=100-999/1000"), true), 100, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::UnexpectedContentRange)
        );
    }

    #[test]
    fn classify_206_total_desconocido() {
        let action = classify(info(206, Some("bytes 100-999/*"), true), 100, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::UnexpectedContentRange)
        );
    }

    #[test]
    fn classify_200_con_offset() {
        let action = classify(info(200, None, true), 4 * MIB, 10 * MIB);
        assert_eq!(action, ResponseAction::RestartFromZero);
    }

    #[test]
    fn classify_200_sin_offset() {
        let action = classify(info(200, None, true), 0, 10 * MIB);
        assert_eq!(action, ResponseAction::Append);
    }

    #[test]
    fn classify_416_completo() {
        let action = classify(info(416, None, true), 1000, 1000);
        assert_eq!(action, ResponseAction::AlreadyComplete);
    }

    #[test]
    fn classify_416_incompleto() {
        let action = classify(info(416, None, true), 500, 1000);
        assert_eq!(action, ResponseAction::RestartFromZero);
    }

    #[test]
    fn classify_416_offset_cero_no_reinicia() {
        let action = classify(info(416, None, true), 0, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::UnexpectedContentRange)
        );
    }

    #[test]
    fn classify_401_hf() {
        let action = classify(info(401, None, true), 0, 1000);
        assert_eq!(action, ResponseAction::Fail(FailureKind::Unauthorized));
    }

    #[test]
    fn classify_403_hf() {
        let action = classify(info(403, None, true), 0, 1000);
        assert_eq!(action, ResponseAction::Fail(FailureKind::Gated));
    }

    #[test]
    fn classify_403_cdn_reintenta() {
        let action = classify(info(403, None, false), 0, 1000);
        assert_eq!(action, ResponseAction::Retry);
    }

    #[test]
    fn classify_401_cdn_reintenta() {
        let action = classify(info(401, None, false), 0, 1000);
        assert_eq!(action, ResponseAction::Retry);
    }

    #[test]
    fn classify_408_reintenta() {
        for from_hf_origin in [true, false] {
            let action = classify(info(408, None, from_hf_origin), 0, 1000);
            assert_eq!(action, ResponseAction::Retry, "{from_hf_origin}");
        }
    }

    #[test]
    fn classify_404() {
        let action = classify(info(404, None, true), 0, 1000);
        assert_eq!(action, ResponseAction::Fail(FailureKind::NotFound));
    }

    #[test]
    fn classify_5xx_y_429() {
        for status in [500, 503, 429] {
            let action = classify(info(status, None, true), 0, 1000);
            assert_eq!(action, ResponseAction::Retry, "{status}");
        }
    }

    #[test]
    fn classify_estado_inesperado_falla_sin_reintento() {
        for status in [204, 301, 400, 405, 410] {
            let action = classify(info(status, None, true), 0, 1000);
            assert_eq!(
                action,
                ResponseAction::Fail(FailureKind::UnexpectedStatus { status }),
                "{status}"
            );
        }
    }

    #[test]
    fn classify_estado_inesperado_fuera_de_hf() {
        let action = classify(info(400, None, false), 0, 1000);
        assert_eq!(
            action,
            ResponseAction::Fail(FailureKind::UnexpectedStatus { status: 400 })
        );
    }

    #[test]
    fn classify_404_sigue_not_found() {
        let action = classify(info(404, None, true), 0, 1000);
        assert_eq!(action, ResponseAction::Fail(FailureKind::NotFound));
    }
}
