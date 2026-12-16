//! Lectura de la ficha (README) de un modelo: texto plano, sin Markdown ni HTML.

const SUMMARY_MIN_CHARS: usize = 40;
const SUMMARY_MAX_CHARS: usize = 600;
const BOM: char = '\u{feff}';
const FRONT_MATTER_FENCE: &str = "---";

/// Bloque de prosa o estructura que el recorrido reconoce; el resto se descarta.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Block {
    Heading,
    Bullet,
    Paragraph(String),
}

/// Quita el BOM y el front matter YAML del principio; sin cierre devuelve el texto entero.
pub fn strip_front_matter(markdown: &str) -> &str {
    let text = markdown.strip_prefix(BOM).unwrap_or(markdown);
    let Some(after_open) = strip_fence_line(text) else {
        return text;
    };
    let mut rest = after_open;
    while !rest.is_empty() {
        let (line, next) = split_line(rest);
        if line.trim_end() == FRONT_MATTER_FENCE {
            return next;
        }
        rest = next;
    }
    text
}

fn strip_fence_line(text: &str) -> Option<&str> {
    let (line, rest) = split_line(text);
    (line.trim_end() == FRONT_MATTER_FENCE).then_some(rest)
}

fn split_line(text: &str) -> (&str, &str) {
    match text.split_once('\n') {
        Some((line, rest)) => (line, rest),
        None => (text, ""),
    }
}

/// Convierte Markdown en línea a texto: enlaces por su texto, sin énfasis ni código.
pub fn clean_inline(text: &str) -> String {
    let without_links = replace_links(text);
    let without_marks = remove_emphasis(&without_links);
    without_marks
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn replace_links(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut scanner = LinkScanner::default();
    let mut i = 0;
    while i < chars.len() {
        // Una imagen a mitad de línea se queda en su texto alternativo, sin el `!`.
        let link_start = if chars[i] == '!' { i + 1 } else { i };
        match scanner.link_at(&chars, link_start) {
            Some((label, next)) => {
                out.push_str(&label);
                i = next;
            }
            None => {
                out.push(chars[i]);
                i += 1;
            }
        }
    }
    out
}

/// Posición del siguiente `target`, recordada para no releer el texto en cada `[`.
#[derive(Default)]
struct NextChar {
    cached: Option<Option<usize>>,
}

impl NextChar {
    fn find(&mut self, chars: &[char], from: usize, target: char) -> Option<usize> {
        match self.cached {
            Some(None) => return None,
            Some(Some(found)) if found >= from => return Some(found),
            _ => {}
        }
        let found = chars
            .get(from..)
            .and_then(|rest| rest.iter().position(|&c| c == target))
            .map(|offset| from + offset);
        self.cached = Some(found);
        found
    }
}

/// Busca enlaces `[texto](url)` en tiempo lineal: cada cierre se localiza una sola vez.
#[derive(Default)]
struct LinkScanner {
    bracket: NextChar,
    paren: NextChar,
}

impl LinkScanner {
    /// Si en `start` hay `[texto](url)`, devuelve el texto y la posición tras el `)`.
    fn link_at(&mut self, chars: &[char], start: usize) -> Option<(String, usize)> {
        if chars.get(start) != Some(&'[') {
            return None;
        }
        let close = self.bracket.find(chars, start + 1, ']')?;
        if chars.get(close + 1) != Some(&'(') {
            return None;
        }
        let end = self.paren.find(chars, close + 2, ')')?;
        Some((chars[start + 1..close].iter().collect(), end + 1))
    }
}

fn remove_emphasis(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    for (i, &c) in chars.iter().enumerate() {
        let keep = match c {
            '*' | '`' => false,
            // El guion bajo dentro de una palabra (`snake_case`) no es énfasis.
            '_' => is_inside_word(&chars, i),
            _ => true,
        };
        if keep {
            out.push(c);
        }
    }
    out
}

fn is_inside_word(chars: &[char], i: usize) -> bool {
    let is_word = |c: Option<&char>| c.is_some_and(|c| c.is_alphanumeric());
    is_word(i.checked_sub(1).and_then(|p| chars.get(p))) && is_word(chars.get(i + 1))
}

/// Primer párrafo de prosa de la ficha (≥ 40 caracteres), cortado a 600.
pub fn card_summary(markdown: &str) -> Option<String> {
    blocks(markdown)
        .into_iter()
        .find_map(|block| match block {
            Block::Paragraph(text) if text.chars().count() >= SUMMARY_MIN_CHARS => Some(text),
            _ => None,
        })
        .map(|text| truncate_at_word(&text, SUMMARY_MAX_CHARS))
}

fn truncate_at_word(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let head: String = text.chars().take(max_chars).collect();
    let cut = match head.rfind(char::is_whitespace) {
        Some(index) => &head[..index],
        None => &head,
    };
    format!("{}…", cut.trim_end())
}

/// Recorre el Markdown por bloques, descartando código, HTML, tablas, citas e insignias.
fn blocks(markdown: &str) -> Vec<Block> {
    let mut walker = BlockWalker::default();
    for line in strip_front_matter(markdown).lines() {
        walker.feed(line.trim());
    }
    walker.finish()
}

#[derive(Default)]
struct BlockWalker {
    blocks: Vec<Block>,
    paragraph: Vec<String>,
    in_fence: bool,
}

impl BlockWalker {
    fn feed(&mut self, line: &str) {
        if line.starts_with("```") || line.starts_with("~~~") {
            self.flush();
            self.in_fence = !self.in_fence;
        } else if self.in_fence {
        } else if line.is_empty() || is_discarded(line) {
            self.flush();
        } else if line.starts_with('#') {
            self.flush();
            self.blocks.push(Block::Heading);
        } else if is_bullet(line) {
            self.flush();
            self.blocks.push(Block::Bullet);
        } else {
            self.paragraph.push(line.to_string());
        }
    }

    fn flush(&mut self) {
        let text = clean_inline(&self.paragraph.join(" "));
        self.paragraph.clear();
        if !text.is_empty() {
            self.blocks.push(Block::Paragraph(text));
        }
    }

    fn finish(mut self) -> Vec<Block> {
        self.flush();
        self.blocks
    }
}

fn is_discarded(line: &str) -> bool {
    ['<', '|', '>'].iter().any(|&c| line.starts_with(c))
        || line.starts_with("![")
        || line.starts_with("[![")
        || is_rule(line)
}

/// Separador (`---`, `***`) o subrayado de título (`===`): tres o más iguales.
fn is_rule(line: &str) -> bool {
    let mut chars = line.chars();
    match chars.next() {
        Some(first @ ('-' | '*' | '=')) => line.len() >= 3 && chars.all(|c| c == first),
        _ => false,
    }
}

fn is_bullet(line: &str) -> bool {
    is_unordered_item(line) || is_ordered_item(line)
}

fn is_unordered_item(line: &str) -> bool {
    ["- ", "* ", "+ "]
        .iter()
        .any(|marker| line.starts_with(marker))
}

fn is_ordered_item(line: &str) -> bool {
    let after_digits = line.trim_start_matches(|c: char| c.is_ascii_digit());
    after_digits.len() != line.len()
        && after_digits
            .strip_prefix('.')
            .is_some_and(|rest| rest.starts_with(' '))
}

#[cfg(test)]
mod tests {
    use super::*;

    const README: &str = include_str!("../../fixtures/hf/readme_base.md");

    #[test]
    fn quita_front_matter() {
        let rest = strip_front_matter("---\nlicense: mit\n---\n# T\n\nTexto…");
        assert!(rest.starts_with("# T"));
    }

    #[test]
    fn front_matter_con_bom() {
        assert_eq!(strip_front_matter("\u{feff}---\na: b\n---\nX"), "X");
    }

    #[test]
    fn front_matter_sin_cierre() {
        let text = "---\na: b\nTexto";
        assert_eq!(strip_front_matter(text), text);
    }

    #[test]
    fn limpia_enlaces_y_enfasis() {
        let cleaned = clean_inline("**Qwen** is [a model](https://x) with `code`");
        assert_eq!(cleaned, "Qwen is a model with code");
    }

    #[test]
    fn conserva_guion_bajo_dentro_de_palabra() {
        assert_eq!(
            clean_inline("usa _mi_variable_ y snake_case"),
            "usa mi_variable y snake_case"
        );
    }

    #[test]
    fn resumen_primer_parrafo() {
        assert_eq!(
            card_summary(README).as_deref(),
            Some(
                "Acme-7B-Instruct is a instruction-tuned language model trained on 3T tokens of mixed web, code and math data, built for chat."
            )
        );
    }

    #[test]
    fn resumen_salta_parrafo_corto() {
        let text = "Hi.\n\nUn párrafo con más de cuarenta caracteres de texto real.";
        assert_eq!(
            card_summary(text).as_deref(),
            Some("Un párrafo con más de cuarenta caracteres de texto real.")
        );
    }

    #[test]
    fn resumen_ignora_codigo() {
        let text = "```\nUn bloque de código con más de cuarenta caracteres dentro.\n```\n\nProsa real con más de cuarenta caracteres de longitud.";
        assert_eq!(
            card_summary(text).as_deref(),
            Some("Prosa real con más de cuarenta caracteres de longitud.")
        );
    }

    #[test]
    fn resumen_ignora_html_tablas_citas() {
        let long = "x".repeat(60);
        let text = format!(
            "<p align=\"center\">{long}</p>\n\n| a | b | {long} |\n\n> [!Note] {long}\n\n![img](a.png) {long}\n\nProsa real con más de cuarenta caracteres de longitud."
        );
        assert_eq!(
            card_summary(&text).as_deref(),
            Some("Prosa real con más de cuarenta caracteres de longitud.")
        );
    }

    #[test]
    fn resumen_corta_a_600() {
        // El carácter 600 cae en mitad de una palabra: el corte retrocede a la anterior.
        let text = format!("x {}", "palabra ".repeat(100));
        let summary = card_summary(&text).expect("hay resumen");
        assert!(summary.chars().count() <= 601);
        assert!(summary.ends_with("palabra…"));
        assert!(!summary.trim_end_matches('…').ends_with("palabr"));
    }

    #[test]
    fn clean_inline_lineal_con_corchetes_sin_cerrar() {
        let open = "[".repeat(262_144);
        assert_eq!(clean_inline(&open), open);
        let repeated = "[a](".repeat(65_536);
        assert_eq!(clean_inline(&repeated), repeated);
    }

    #[test]
    fn imagen_a_mitad_de_linea_queda_en_su_texto() {
        assert_eq!(
            clean_inline("texto ![alt](http://x/a.png) fin"),
            "texto alt fin"
        );
    }

    #[test]
    fn descarta_separadores_y_subrayados() {
        let text = "---\n***\n===\nTexto largo de más de cuarenta caracteres aquí.\n----";
        assert_eq!(
            card_summary(text).as_deref(),
            Some("Texto largo de más de cuarenta caracteres aquí.")
        );
    }

    #[test]
    fn resumen_corte_multibyte() {
        let summary = card_summary(&"ñ".repeat(700)).expect("hay resumen");
        assert!(summary.chars().count() <= 601);
    }

    #[test]
    fn resumen_vacio() {
        assert_eq!(card_summary(""), None);
        assert_eq!(card_summary("---\nlicense: mit\n---\n"), None);
    }

    #[test]
    fn resumen_script_es_texto() {
        let text = "<script>alert(1)</script>\n\nTexto largo de más de cuarenta caracteres aquí.";
        let summary = card_summary(text).expect("hay resumen");
        assert_eq!(summary, "Texto largo de más de cuarenta caracteres aquí.");
        assert!(!summary.contains("<script>"));
    }
}
