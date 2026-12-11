import MarkdownIt, { type MarkdownIt as MarkdownItInstance, type RendererRule, type Token } from "markdown-it";

const ALLOWED_SCHEMES = ["http:", "https:", "mailto:"];
const SCHEME_PREFIX = /^[a-z][a-z0-9+.-]*:/;
const TEXT_ALIGN_STYLE = /^text-align:(left|center|right)$/;

// Un escape de porcentaje inválido rechaza el enlace: ante la duda se falla en cerrado.
function decodeOrNull(url: string): string | null {
  try {
    return decodeURIComponent(url);
  } catch {
    return null;
  }
}

// markdown-it ya codifica el destino (`java	script:` llega como `java%09script:`), pero el navegador
// ignora tabuladores y saltos de línea dentro del esquema: se decodifica y se descartan antes de comprobar.
function withoutControlAndSpaces(text: string): string {
  return [...text].filter((char) => char.charCodeAt(0) > 0x20).join("");
}

function isSafeLink(url: string): boolean {
  const decoded = decodeOrNull(url);
  if (decoded === null) return false;
  const target = withoutControlAndSpaces(decoded).toLowerCase();
  if (target.startsWith("//")) return false;
  const scheme = SCHEME_PREFIX.exec(target)?.[0];
  return scheme === undefined || ALLOWED_SCHEMES.includes(scheme);
}

// La CSP (`style-src 'self'`) prohíbe `style` en línea: la alineación se pasa a una clase de app.css.
function alignmentToClass(token: Token): void {
  const align = TEXT_ALIGN_STYLE.exec(String(token.attrGet("style") ?? ""))?.[1];
  if (align === undefined) return;
  token.attrs = (token.attrs ?? []).filter(([name]) => name !== "style");
  token.attrSet("class", `align-${align}`);
}

const renderTokenAsIs: RendererRule = (tokens, idx, options, _env, self) =>
  self.renderToken(tokens, idx, options);

function wrapRule(
  md: MarkdownItInstance,
  rule: string,
  prepare: (token: Token) => void,
): void {
  const original = md.renderer.rules[rule] ?? renderTokenAsIs;
  md.renderer.rules[rule] = (tokens, idx, options, env, self) => {
    prepare(tokens[idx]);
    return original(tokens, idx, options, env, self);
  };
}

function createMarkdown(): MarkdownItInstance {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
  md.validateLink = isSafeLink;
  md.renderer.rules.image = (tokens, idx) =>
    `[imagen: ${md.utils.escapeHtml(tokens[idx].content)}]`;
  wrapRule(md, "link_open", (token) => token.attrSet("rel", "noopener noreferrer"));
  wrapRule(md, "th_open", alignmentToClass);
  wrapRule(md, "td_open", alignmentToClass);
  return md;
}

const markdown = createMarkdown();

export function renderMarkdown(source: string): string {
  return markdown.render(source);
}
