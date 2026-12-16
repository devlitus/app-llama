//! Lectura de la ficha (README) de un modelo: texto plano, sin Markdown ni HTML.

use serde::Serialize;

const SUMMARY_MIN_CHARS: usize = 40;
const SUMMARY_MAX_CHARS: usize = 600;
const SECTION_MAX_CHARS: usize = 400;
const SECTION_MAX_BULLETS: usize = 5;
const BULLET_SEPARATOR: &str = "; ";
const BOM: char = '\u{feff}';
const FRONT_MATTER_FENCE: &str = "---";

/// Bloque de prosa o estructura que el recorrido reconoce; el resto se descarta.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Block {
    Heading { level: usize, text: String },
    Bullet(String),
    Paragraph(String),
}

/// Categoría de una sección de la ficha, en el orden en que se muestran.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CardSectionKind {
    Description,
    IntendedUse,
    Limitations,
    Training,
}

impl CardSectionKind {
    const ALL: [Self; 4] = [
        Self::Description,
        Self::IntendedUse,
        Self::Limitations,
        Self::Training,
    ];

    fn keywords(self) -> &'static [&'static str] {
        match self {
            Self::Description => &[
                "overview",
                "summary",
                "description",
                "highlights",
                "introduction",
            ],
            Self::IntendedUse => &["intended use", "uses", "use case"],
            Self::Limitations => &["limitation", "bias", "risk"],
            Self::Training => &["training", "dataset"],
        }
    }

    fn matches(self, title: &str) -> bool {
        let title = title.to_lowercase();
        self.keywords()
            .iter()
            .any(|keyword| title.contains(keyword))
    }
}

/// Sección de la ficha del proveedor, en texto plano y en su idioma original.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CardSection {
    pub kind: CardSectionKind,
    pub text: String,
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

/// Secciones de la ficha reconocidas por su título, una por categoría y en orden fijo.
pub fn card_sections(markdown: &str) -> Vec<CardSection> {
    let blocks = blocks(markdown);
    CardSectionKind::ALL
        .into_iter()
        .filter_map(|kind| {
            let heading = blocks.iter().position(|block| match block {
                Block::Heading { level, text } => *level <= 4 && kind.matches(text),
                _ => false,
            })?;
            let text = section_text(&blocks[heading..])?;
            Some(CardSection {
                kind,
                text: truncate_at_word(&text, SECTION_MAX_CHARS),
            })
        })
        .collect()
}

/// Contenido bajo el título que abre `from`: primer párrafo o hasta 5 viñetas seguidas.
fn section_text(from: &[Block]) -> Option<String> {
    let Some((Block::Heading { level, .. }, body)) = from.split_first() else {
        return None;
    };
    let body: Vec<&Block> = body
        .iter()
        .take_while(|block| !matches!(block, Block::Heading { level: next, .. } if next <= level))
        .filter(|block| !matches!(block, Block::Heading { .. }))
        .collect();
    match body.first()? {
        Block::Paragraph(text) => Some(text.clone()),
        _ => {
            let bullets: Vec<&str> = body
                .iter()
                .map_while(|block| match block {
                    Block::Bullet(text) => Some(text.as_str()),
                    _ => None,
                })
                .take(SECTION_MAX_BULLETS)
                .collect();
            Some(bullets.join(BULLET_SEPARATOR))
        }
    }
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
        walker.feed(line);
    }
    walker.finish()
}

#[derive(Default)]
struct BlockWalker {
    blocks: Vec<Block>,
    paragraph: Vec<String>,
    in_fence: bool,
    list: ListState,
}

/// Estado de la lista en curso; la sangría se cuenta en caracteres de espacio.
#[derive(Default, Clone, Copy)]
enum ListState {
    #[default]
    Closed,
    /// La última línea reconocida es una viñeta: la prosa que siga la continúa.
    Item { indent: usize },
    /// Dentro de una subviñeta descartada: sus líneas de continuación también se descartan.
    Nested { parent_indent: usize },
}

impl BlockWalker {
    fn feed(&mut self, raw_line: &str) {
        let line = raw_line.trim();
        let indent = raw_line.len() - raw_line.trim_start().len();
        if line.starts_with("```") || line.starts_with("~~~") {
            self.flush();
            self.in_fence = !self.in_fence;
        } else if self.in_fence {
        } else if line.is_empty() || is_discarded(line) {
            self.flush();
        } else if line.starts_with('#') {
            self.flush();
            self.blocks.push(heading_block(line));
        } else if is_bullet(line) {
            self.feed_bullet(line, indent);
        } else {
            match self.list {
                ListState::Closed => self.paragraph.push(line.to_string()),
                ListState::Item { .. } => self.continue_bullet(line),
                ListState::Nested { .. } => {}
            }
        }
    }

    fn feed_bullet(&mut self, line: &str, indent: usize) {
        match self.list {
            // Más sangría que la viñeta abierta: subviñeta, que se ignora.
            ListState::Item { indent: open }
            | ListState::Nested {
                parent_indent: open,
            } if indent > open => {
                self.list = ListState::Nested {
                    parent_indent: open,
                };
            }
            _ => {
                self.flush();
                self.push_bullet(line, indent);
            }
        }
    }

    fn continue_bullet(&mut self, line: &str) {
        if let Some(Block::Bullet(text)) = self.blocks.last_mut() {
            text.push(' ');
            text.push_str(&clean_inline(line));
        }
    }

    fn push_bullet(&mut self, line: &str, indent: usize) {
        let marker_free = line
            .trim_start_matches(|c: char| c.is_ascii_digit())
            .trim_start_matches(['.', '-', '*', '+']);
        let text = clean_inline(marker_free);
        if !text.is_empty() {
            self.list = ListState::Item { indent };
            self.blocks.push(Block::Bullet(text));
        }
    }

    fn flush(&mut self) {
        self.list = ListState::Closed;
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

fn heading_block(line: &str) -> Block {
    let title = line.trim_start_matches('#');
    Block::Heading {
        level: line.len() - title.len(),
        text: clean_inline(title),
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

    fn section_text(markdown: &str, kind: CardSectionKind) -> Option<String> {
        card_sections(markdown)
            .into_iter()
            .find(|section| section.kind == kind)
            .map(|section| section.text)
    }

    #[test]
    fn secciones_del_fixture() {
        let kinds: Vec<_> = card_sections(README).iter().map(|s| s.kind).collect();
        assert_eq!(
            kinds,
            [
                CardSectionKind::Description,
                CardSectionKind::IntendedUse,
                CardSectionKind::Limitations
            ]
        );
    }

    #[test]
    fn seccion_toma_vinetas() {
        let text = section_text(
            "## Limitations\n- a\n- b\n* c",
            CardSectionKind::Limitations,
        );
        assert_eq!(text.as_deref(), Some("a; b; c"));
    }

    #[test]
    fn seccion_max_cinco_vinetas() {
        let markdown = format!("## Limitations\n{}", "- item\n".repeat(7));
        let text = section_text(&markdown, CardSectionKind::Limitations).expect("hay sección");
        assert_eq!(text.split("; ").count(), 5);
    }

    #[test]
    fn seccion_hasta_siguiente_titulo() {
        let text = section_text("## Uses\nX\n## Other\nY", CardSectionKind::IntendedUse);
        assert_eq!(text.as_deref(), Some("X"));
    }

    #[test]
    fn subtitulo_no_corta() {
        let text = section_text("## Training\n### Data\nTexto", CardSectionKind::Training);
        assert_eq!(text.as_deref(), Some("Texto"));
    }

    #[test]
    fn titulo_de_igual_nivel_corta() {
        let text = section_text("### Uses\n## Other\nY", CardSectionKind::IntendedUse);
        assert_eq!(text, None);
    }

    #[test]
    fn primera_coincidencia_por_categoria() {
        let markdown = "## Overview\nUno\n## Model Summary\nDos";
        let sections = card_sections(markdown);
        assert_eq!(sections.len(), 1);
        assert_eq!(sections[0].text, "Uno");
    }

    #[test]
    fn titulos_insensibles_a_mayusculas() {
        let text = section_text("## INTENDED USE\nX", CardSectionKind::IntendedUse);
        assert_eq!(text.as_deref(), Some("X"));
    }

    #[test]
    fn seccion_corta_a_400() {
        let markdown = format!("## Overview\n{}", "palabra ".repeat(120));
        let text = section_text(&markdown, CardSectionKind::Description).expect("hay sección");
        assert!(text.chars().count() <= 401);
        assert!(text.ends_with('…'));
    }

    #[test]
    fn seccion_vacia_se_omite() {
        let text = section_text("## Limitations\n\n## Otro\nX", CardSectionKind::Limitations);
        assert_eq!(text, None);
    }

    #[test]
    fn titulo_dentro_de_codigo_no_cuenta() {
        assert!(card_sections("```\n## Training\nTexto\n```").is_empty());
    }

    #[test]
    fn vineta_con_continuacion() {
        let markdown = "## Limitations\n- May produce incorrect\n  answers in some domains.\n- Second limitation.";
        assert_eq!(
            section_text(markdown, CardSectionKind::Limitations).as_deref(),
            Some("May produce incorrect answers in some domains.; Second limitation.")
        );
    }

    #[test]
    fn resumen_no_toma_continuacion_de_vineta() {
        let markdown = "- Una viñeta que se parte\n  en dos líneas de más de cuarenta caracteres.";
        assert_eq!(card_summary(markdown), None);
    }

    #[test]
    fn subvineta_no_cuenta_como_vineta() {
        let markdown = format!("## Limitations\n- a\n  - sub\n{}", "- item\n".repeat(4));
        let text = section_text(&markdown, CardSectionKind::Limitations).expect("hay sección");
        assert_eq!(text, "a; item; item; item; item");
    }

    #[test]
    fn lista_con_sangria_toma_todas() {
        let markdown = "## Limitations\n  - a\n  - b\n  - c";
        let text = section_text(markdown, CardSectionKind::Limitations).expect("hay sección");
        assert_eq!(text, "a; b; c");
    }

    #[test]
    fn continuacion_de_subvineta_se_descarta() {
        let markdown = "## Limitations\n- Parent\n  - sub that is\n    wrapped here\n- Next";
        let text = section_text(markdown, CardSectionKind::Limitations).expect("hay sección");
        assert_eq!(text, "Parent; Next");
    }

    #[test]
    fn sin_secciones() {
        assert!(card_sections("# Título\n\nTexto\n\n## Otro\nY").is_empty());
    }
}
