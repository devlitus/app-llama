use super::HistoryError;

pub const AUTO_TITLE_CHARS: usize = 60;
pub const MAX_TITLE_CHARS: usize = 120;
const FALLBACK_TITLE: &str = "Conversación";

/// Título de una conversación nueva a partir del primer mensaje del usuario.
/// Cuenta `char`, nunca bytes, para no partir un carácter multibyte.
pub fn auto_title(text: &str) -> String {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return FALLBACK_TITLE.to_string();
    }
    if collapsed.chars().count() <= AUTO_TITLE_CHARS {
        return collapsed;
    }
    let head: String = collapsed.chars().take(AUTO_TITLE_CHARS).collect();
    format!("{}…", head.trim_end())
}

/// Título elegido por el usuario: sin espacios en los bordes y de 1 a 120 `char`.
pub fn validate_title(title: &str) -> Result<String, HistoryError> {
    let trimmed = title.trim();
    if trimmed.is_empty() || trimmed.chars().count() > MAX_TITLE_CHARS {
        return Err(HistoryError::InvalidTitle);
    }
    Ok(trimmed.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titulo_colapsa_espacios_y_saltos() {
        assert_eq!(auto_title("  Explica\n\nlos   GGUF  "), "Explica los GGUF");
    }

    #[test]
    fn titulo_de_60_no_se_recorta() {
        let text = "a".repeat(60);

        assert_eq!(auto_title(&text), text);
    }

    #[test]
    fn titulo_de_61_se_recorta_con_elipsis() {
        let expected = format!("{}…", "a".repeat(60));

        assert_eq!(auto_title(&"a".repeat(61)), expected);
    }

    #[test]
    fn titulo_quita_espacio_antes_de_elipsis() {
        let text = format!("{} bbbb", "a".repeat(59));
        let expected = format!("{}…", "a".repeat(59));

        assert_eq!(auto_title(&text), expected);
    }

    #[test]
    fn titulo_no_parte_multibyte() {
        let text = format!("{}🦙zz", "a".repeat(59));
        let expected = format!("{}🦙…", "a".repeat(59));

        assert_eq!(auto_title(&text), expected);
    }

    #[test]
    fn titulo_vacio_usa_conversacion() {
        assert_eq!(auto_title("   \n "), "Conversación");
    }

    #[test]
    fn validar_titulo_recorta() {
        assert_eq!(validate_title("  Nuevo  "), Ok("Nuevo".to_string()));
    }

    #[test]
    fn validar_titulo_rechaza_vacio_y_blanco() {
        assert_eq!(validate_title(""), Err(HistoryError::InvalidTitle));
        assert_eq!(validate_title("   "), Err(HistoryError::InvalidTitle));
    }

    #[test]
    fn validar_titulo_limite_120() {
        assert!(validate_title(&"ñ".repeat(120)).is_ok());
        assert_eq!(
            validate_title(&"ñ".repeat(121)),
            Err(HistoryError::InvalidTitle)
        );
    }
}
