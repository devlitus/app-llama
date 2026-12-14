import { describe, expect, it } from "vitest";
import appCss from "./app.css?raw";
import chatCss from "./lib/chat/chat.css?raw";
import downloadsCss from "./lib/downloads/downloads.css?raw";
import exploreCss from "./lib/hf/explore.css?raw";
import navHistoryCss from "./lib/history/nav-history.css?raw";
import libraryCss from "./lib/library/library.css?raw";
import runCss from "./lib/server/run.css?raw";
import settingsCss from "./lib/settings/settings.css?raw";
import variantRowSource from "./lib/hf/VariantRow.svelte?raw";

function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => channelToLinear(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const [light, dark] = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function mixSrgb(hexA: string, hexB: string, percentA: number): string {
  const channels = [1, 3, 5].map((i) => {
    const a = parseInt(hexA.slice(i, i + 2), 16);
    const b = parseInt(hexB.slice(i, i + 2), 16);
    return Math.round((a * percentA + b * (100 - percentA)) / 100);
  });
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

const EXPECTED_TOKENS: Record<string, string> = {
  "color-bg": "#141416",
  "color-surface": "#1C1D22",
  "color-border": "#2A2B31",
  "color-border-strong": "#34363E",
  "color-text": "#ECEDF0",
  "color-text-muted": "#9A9CA5",
  "color-accent": "#7C8CFF",
  "color-on-accent": "#141416",
  "color-fit-gpu": "#4ADE80",
  "color-fit-gpu-text": "#7FE0A8",
  "color-fit-ram": "#F5B14C",
  "color-fit-ram-text": "#F2C98A",
  "color-fit-nofit": "#6B6E78",
  "color-fit-nofit-text": "#B4B6BE",
  "color-danger": "#F87171",
  "color-success": "#4ADE80",
  "color-warning": "#F5B14C",
  "color-info": "#7C8CFF",
  "color-success-text": "#7FE0A8",
  "color-warning-text": "#F2C98A",
};

const EXPECTED_NON_COLOR_TOKENS: Record<string, string> = {
  "radius-sm": "8px",
  "radius-md": "10px",
  "radius-lg": "14px",
  "font-sans": 'system-ui, -apple-system, "Segoe UI", sans-serif',
  "font-mono": 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace',
};

function parseColorTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    tokens[match[1]] = match[2].toUpperCase();
  }
  return tokens;
}

function declaresToken(css: string, name: string, value: string): boolean {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(String.raw`--${name}\s*:\s*${escaped}\s*;`).test(css);
}

function withoutRootBlock(css: string): string {
  return css.replace(/:root\s*\{[^}]*\}/, "");
}

const tokens = parseColorTokens(appCss);

describe("contrastRatio", () => {
  it("contraste_blanco_negro_es_21", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 2);
  });

  it("contraste_mismo_color_es_1", () => {
    expect(contrastRatio("#7C8CFF", "#7C8CFF")).toBe(1);
  });
});

describe("tokens de tema", () => {
  it("tokens_definidos_con_su_valor", () => {
    expect(tokens).toEqual(EXPECTED_TOKENS);
  });

  it("tokens_de_radio_y_fuente_definidos", () => {
    for (const [name, value] of Object.entries(EXPECTED_NON_COLOR_TOKENS)) {
      expect(declaresToken(appCss, name, value)).toBe(true);
    }
  });

  it("declaracion_de_token_tolera_espacios", () => {
    expect(declaresToken("--radius-sm:8px;", "radius-sm", "8px")).toBe(true);
    expect(declaresToken("--radius-sm :  8px ;", "radius-sm", "8px")).toBe(true);
    expect(declaresToken("--radius-sm: 9px;", "radius-sm", "8px")).toBe(false);
  });

  it("tema_oscuro_global", () => {
    expect(appCss).toContain("color-scheme: dark;");
  });

  it("contraste_texto_sobre_fondos", () => {
    for (const text of ["color-text", "color-text-muted"]) {
      for (const base of ["color-bg", "color-surface"]) {
        expect(contrastRatio(tokens[text], tokens[base])).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("contraste_texto_de_encaje", () => {
    for (const text of ["color-fit-gpu-text", "color-fit-ram-text", "color-fit-nofit-text"]) {
      expect(contrastRatio(tokens[text], tokens["color-surface"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("contraste_textos_de_estado", () => {
    for (const text of ["color-success-text", "color-warning-text", "color-accent", "color-text-muted"]) {
      expect(contrastRatio(tokens[text], tokens["color-surface"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("contraste_boton_primario", () => {
    expect(contrastRatio(tokens["color-on-accent"], tokens["color-accent"])).toBeGreaterThanOrEqual(4.5);
  });

  it("contraste_error", () => {
    for (const base of ["color-bg", "color-surface"]) {
      expect(contrastRatio(tokens["color-danger"], tokens[base])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("contraste_puntos_de_encaje", () => {
    for (const dot of ["color-fit-gpu", "color-fit-ram", "color-fit-nofit"]) {
      expect(contrastRatio(tokens[dot], tokens["color-surface"])).toBeGreaterThanOrEqual(3);
    }
  });

  it("sin_hex_fuera_de_root", () => {
    const hex = /#[0-9a-fA-F]{3,8}\b/;
    expect(withoutRootBlock(appCss)).not.toMatch(hex);
    expect(exploreCss).not.toMatch(hex);
    expect(downloadsCss).not.toMatch(hex);
    expect(libraryCss).not.toMatch(hex);
    expect(runCss).not.toMatch(hex);
    expect(chatCss).not.toMatch(hex);
    expect(navHistoryCss).not.toMatch(hex);
    expect(settingsCss).not.toMatch(hex);
  });
});

function tableCellSelectors(): string[] {
  const cellClasses = [...variantRowSource.matchAll(/<td class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/));
  return ["td", "th", ...cellClasses.map((name) => `.${name}`)];
}

function selectorsDeclaringDisplay(css: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, , body]) => /(^|[\s;])display\s*:/.test(body))
    .flatMap(([, selector]) => selector.split(","))
    .map((selector) => selector.trim());
}

describe("tabla de variantes", () => {
  it("celdas_sin_display_propio", () => {
    const cells = tableCellSelectors();
    const offenders = selectorsDeclaringDisplay(exploreCss).filter((selector) =>
      cells.some((cell) => selector.split(/\s+/).pop() === cell),
    );
    expect(offenders).toEqual([]);
  });

  it("celdas_con_clases_literales", () => {
    expect(variantRowSource.match(/<td[^>]*class=\{/g)).toBeNull();
    expect(variantRowSource.match(/<td[^>]*class:/g)).toBeNull();
  });
});

function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

interface AtBlock {
  header: string;
  content: string;
  rest: string;
}

function extractAtBlock(css: string, headerPattern: RegExp): AtBlock | null {
  const match = headerPattern.exec(css);
  if (!match) return null;
  const open = css.indexOf("{", match.index);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}") depth--;
    if (depth === 0) {
      return {
        header: normalizeSpaces(css.slice(match.index, open)),
        content: css.slice(open + 1, i),
        rest: css.slice(0, match.index) + css.slice(i + 1),
      };
    }
  }
  return null;
}

function ruleBody(css: string, selector: string): string {
  const wanted = normalizeSpaces(selector);
  for (const [, rawSelector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (normalizeSpaces(rawSelector.replace(/\/\*[\s\S]*?\*\//g, "")) === wanted) return normalizeSpaces(body);
  }
  return "";
}

function containerBlock(css: string): { maxWidthRem: number; content: string; rest: string } {
  const block = extractAtBlock(css, /@container\s+content\s*\(max-width:/);
  const width = /max-width:\s*([\d.]+)rem/.exec(block?.header ?? "");
  return { maxWidthRem: width ? Number(width[1]) : NaN, content: block?.content ?? "", rest: block?.rest ?? css };
}

const SUPPORTS_FALLBACK = /@supports\s+not\s+selector\(::-webkit-scrollbar\)/;
const appSupports = extractAtBlock(appCss, SUPPORTS_FALLBACK);
const appTopLevel = appSupports?.rest ?? appCss;
const explore = containerBlock(exploreCss);

function declaredPx(css: string, token: string): number {
  const match = new RegExp(String.raw`--${token}:\s*(\d+)px;`).exec(css);
  return match ? Number(match[1]) : NaN;
}

function flexBasisRem(declaration: string, property: string): number {
  const match = new RegExp(String.raw`${property}:\s*\d+ \d+ ([\d.]+)rem`).exec(declaration);
  return match ? Number(match[1]) : NaN;
}

describe("respiro visual y barras de scroll", () => {
  it("tokens_de_espaciado_definidos", () => {
    const scale = ["4px", "8px", "12px", "16px", "20px", "24px", "32px", "48px"];
    scale.forEach((value, index) => {
      expect(appCss).toContain(`--space-${index + 1}: ${value};`);
    });
  });

  it("scrollbar_webkit_global", () => {
    expect(ruleBody(appTopLevel, "::-webkit-scrollbar")).toContain("width: 8px");
    expect(ruleBody(appTopLevel, "::-webkit-scrollbar")).toContain("height: 8px");
    expect(ruleBody(appTopLevel, "::-webkit-scrollbar-track")).toContain("background: transparent");
    const thumb = ruleBody(appTopLevel, "::-webkit-scrollbar-thumb");
    expect(thumb).toContain("var(--color-border-strong)");
    expect(thumb).toContain("var(--radius-sm)");
    expect(ruleBody(appTopLevel, "::-webkit-scrollbar-thumb:hover")).toContain("var(--");
  });

  it("scrollbar_estandar_solo_sin_webkit", () => {
    expect(appSupports).not.toBeNull();
    expect(appSupports?.content).toContain("scrollbar-width: thin");
    expect(appSupports?.content).toContain("scrollbar-color: var(--color-border-strong) transparent");
    expect(appTopLevel).not.toMatch(/scrollbar-width|scrollbar-color/);
  });

  it("scrollbar_sin_colores_literales", () => {
    const scrollbarBodies = [...appTopLevel.matchAll(/([^{}]*::-webkit-scrollbar[^{}]*)\{([^}]*)\}/g)].map((m) => m[2]);
    expect(scrollbarBodies.length).toBeGreaterThan(0);
    for (const body of [...scrollbarBodies, appSupports?.content ?? ""]) {
      expect(body).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(body).not.toMatch(/rgb\(|hsl\(/);
    }
  });

  it("shell_ocupa_la_ventana", () => {
    const shell = ruleBody(appTopLevel, ".shell");
    expect(shell).toContain("height: 100vh");
    expect(shell).not.toContain("min-height: 100vh");
    const main = ruleBody(appTopLevel, "main");
    expect(main).toContain("min-height: 0");
    expect(main).toContain("overflow-y: auto");
    expect(main).toContain("container: content / inline-size");
  });

  it("explore_sin_alturas_magicas", () => {
    expect(exploreCss).not.toMatch(/calc\(\s*100vh/);
    expect(exploreCss).not.toMatch(/max-height/);
    expect(exploreCss).not.toMatch(/@media\s*\(max-width:\s*760px\)/);
  });

  it("explore_sin_scroll_exterior", () => {
    expect(ruleBody(explore.rest, "main:has(> .explore)")).toContain("overflow: hidden");
    const exploreRule = ruleBody(explore.rest, ".explore");
    expect(exploreRule).toContain("height: 100%");
    expect(exploreRule).toContain("min-height: 0");
    expect(exploreRule).toContain("flex-wrap: nowrap");
    expect(exploreRule).toContain("align-items: stretch");
  });

  it("columnas_con_scroll_propio", () => {
    for (const selector of [".explore-list", ".explore-detail"]) {
      const body = ruleBody(explore.rest, selector);
      for (const declaration of ["min-height: 0", "overflow-y: auto", "scrollbar-gutter: stable", "box-sizing: border-box"]) {
        expect(body).toContain(declaration);
      }
    }
  });

  it("punto_de_apilado_coincide_con_columnas", () => {
    const listBasis = flexBasisRem(ruleBody(explore.rest, ".explore-list"), "flex");
    const detailBasis = flexBasisRem(ruleBody(explore.rest, ".explore-detail"), "flex");
    const gapToken = /gap:\s*var\(--(space-\d)\)/.exec(ruleBody(explore.rest, ".explore"));
    const gapRem = declaredPx(appCss, gapToken?.[1] ?? "") / 16;
    expect(explore.maxWidthRem).toBe(listBasis + detailBasis + gapRem);
    expect(explore.maxWidthRem).toBe(44);
  });

  it("apilado_un_solo_scroll", () => {
    const stacked = ruleBody(explore.content, ".explore");
    expect(stacked).toContain("flex-direction: column");
    expect(stacked).toContain("overflow-y: auto");
    const columns = ruleBody(explore.content, ".explore-list, .explore-detail");
    expect(columns).toContain("overflow: visible");
    expect(columns).toContain("flex: 0 0 auto");
  });

  it("explore_usa_tokens_de_espaciado", () => {
    expect(ruleBody(explore.rest, ".search-field")).toContain("gap: var(--space-3)");
    expect(ruleBody(explore.rest, ".explore")).toContain("gap: var(--space-7)");
    expect(ruleBody(explore.rest, ".explore-detail")).toContain("padding: var(--space-6)");
    expect(ruleBody(explore.rest, ".result-list")).toContain("gap: var(--space-2)");
    expect(ruleBody(explore.rest, ".explore-detail table")).toContain("border-spacing: 0 var(--space-2)");
    expect(ruleBody(explore.rest, ".explore-header")).toContain("padding-bottom: var(--space-2)");
  });

  it("boton_descargar_no_se_recorta", () => {
    const body = ruleBody(explore.rest, ".variant-action .button-primary, .variant-action .button-secondary");
    expect(body).toContain("white-space: nowrap");
    expect(body).toContain("min-width: 7.5rem");
  });
  it("tokens_de_anillo_de_foco", () => {
    expect(appCss).toContain("--focus-ring-width: 2px;");
    expect(appCss).toContain("--focus-ring-offset: 2px;");
    expect(appCss).toContain("--focus-ring-space: calc(var(--focus-ring-width) + var(--focus-ring-offset));");
  });

  it("foco_global_usa_los_tokens", () => {
    const focus = ruleBody(appTopLevel, "button:focus-visible, input:focus-visible, select:focus-visible");
    expect(focus).toContain("outline: var(--focus-ring-width) solid var(--color-accent)");
    expect(focus).toContain("outline-offset: var(--focus-ring-offset)");
    expect(focus).not.toContain("2px");
  });

  it("lista_reserva_el_anillo_de_foco", () => {
    const list = ruleBody(explore.rest, ".explore-list");
    expect(list).toContain("padding-inline-start: var(--focus-ring-space)");
    expect(list).toContain("padding-block-start: var(--focus-ring-space)");
  });

  it("lados_finales_cubren_el_anillo", () => {
    const ringSpace = declaredPx(appCss, "focus-ring-width") + declaredPx(appCss, "focus-ring-offset");
    const list = ruleBody(explore.rest, ".explore-list");
    const detail = ruleBody(explore.rest, ".explore-detail");
    const declared = [
      [list, "padding-inline-end"],
      [list, "padding-block-end"],
      [detail, "padding"],
    ].map(([body, property]) => {
      const token = new RegExp(String.raw`(?:^|[\s;])${property}:\s*var\(--(space-\d)\)`).exec(body);
      return declaredPx(appCss, token?.[1] ?? "");
    });
    expect(declared).toEqual([16, 16, 24]);
    for (const px of declared) expect(px).toBeGreaterThanOrEqual(ringSpace);
  });

  it("explore_sin_outline_propio", () => {
    expect(exploreCss).not.toMatch(/\boutline(-offset)?\s*:/);
  });

  it("base_compartida_en_app_css", () => {
    expect(ruleBody(appTopLevel, ".empty-state")).toContain("color: var(--color-text-muted)");
    expect(ruleBody(appTopLevel, ".error-text")).toContain("color: var(--color-danger)");
    expect(ruleBody(explore.rest, ".empty-state")).toBe("");
    expect(ruleBody(explore.rest, ".error-text")).toBe("");
  });

  it("icon_button_tactil", () => {
    const body = ruleBody(appTopLevel, ".icon-button");
    expect(body).toContain("width: 44px");
    expect(body).toContain("height: 44px");
    expect(body).toContain("var(--radius-sm)");
    expect(body).not.toContain("#");
  });

  it("link_button_tactil", () => {
    const body = ruleBody(appTopLevel, ".link-button");
    expect(body).toContain("min-height: 44px");
    expect(body).toContain("color: var(--color-accent)");
  });

  it("descargas_css_sin_outline_ni_overflow", () => {
    expect(downloadsCss).not.toMatch(/\boutline(-offset)?\s*:/);
    expect(downloadsCss).not.toMatch(/\boverflow(-[xy])?\s*:/);
  });

  it("barras_con_pseudo_elementos", () => {
    expect(ruleBody(downloadsCss, ".progress-bar")).toContain("appearance: none");
    expect(ruleBody(downloadsCss, ".progress-bar::-webkit-progress-bar")).toContain("var(--");
    expect(ruleBody(downloadsCss, ".progress-bar::-webkit-progress-value")).toContain("var(--");
    expect(ruleBody(downloadsCss, ".progress-thick")).toContain("height: 12px");
    expect(ruleBody(downloadsCss, ".progress-thin")).toContain("height: 4px");
  });

  it("descargas_punto_de_apilado", () => {
    const stacking = containerBlock(downloadsCss);
    const focusBasis = flexBasisRem(ruleBody(stacking.rest, ".downloads-focus"), "flex");
    const asideBasis = flexBasisRem(ruleBody(stacking.rest, ".downloads-aside"), "flex");
    const gapToken = /gap:\s*var\(--(space-\d)\)/.exec(ruleBody(stacking.rest, ".downloads-layout"));
    const gapRem = declaredPx(appCss, gapToken?.[1] ?? "") / 16;
    expect(stacking.maxWidthRem).toBe(focusBasis + asideBasis + gapRem);
    expect(stacking.maxWidthRem).toBe(45.5);
  });

  it("descargas_fila_sin_envoltorio", () => {
    const stacking = containerBlock(downloadsCss);
    const layout = ruleBody(stacking.rest, ".downloads-layout");
    expect(layout).toContain("flex-wrap: nowrap");
    expect(layout).toContain("gap: var(--space-6)");
    expect(ruleBody(stacking.content, ".downloads-layout")).toContain("flex-direction: column");
    expect(ruleBody(stacking.content, ".downloads-focus, .downloads-aside")).toContain("flex: 0 0 auto");
  });

  it("descargas_apilado_gana_en_la_cascada", () => {
    const stacking = containerBlock(downloadsCss);
    const afterBlock = downloadsCss.slice(downloadsCss.indexOf(stacking.content) + stacking.content.length);
    expect(afterBlock).not.toMatch(/\.downloads-(layout|focus|aside)\b/);
  });

  it("contraste_aviso_de_error", () => {
    const background =
      /background:\s*color-mix\(in srgb, var\(--color-danger\) (\d+)%, var\(--color-surface\)\)/.exec(
        ruleBody(downloadsCss, ".download-alert"),
      );
    expect(background).not.toBeNull();
    const mixed = mixSrgb(tokens["color-danger"], tokens["color-surface"], Number(background?.[1]));
    expect(contrastRatio(tokens["color-danger"], mixed)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokens["color-text"], mixed)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("biblioteca en tarjetas", () => {
  it("biblioteca_css_sin_outline", () => {
    expect(libraryCss).not.toMatch(/\boutline(-offset)?\s*:/);
  });

  it("rejilla_de_tarjetas_fluida", () => {
    const body = ruleBody(libraryCss, ".library-grid");
    expect(body).toContain("display: grid");
    expect(body).toContain("grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr))");
    expect(body).toContain("gap: var(--space-4)");
    expect(body).toContain("list-style: none");
  });

  it("tarjeta_enlace_estirado", () => {
    expect(ruleBody(libraryCss, ".library-card")).toContain("position: relative");
    const stretched = ruleBody(libraryCss, ".card-open::after");
    expect(stretched).toContain('content: ""');
    expect(stretched).toContain("position: absolute");
    expect(stretched).toContain("inset: 0");
    const actions = ruleBody(libraryCss, ".card-actions");
    expect(actions).toContain("position: relative");
    expect(actions).toContain("z-index: 1");
  });

  it("tarjeta_estado_con_tokens", () => {
    expect(ruleBody(libraryCss, ".card-status-warning")).toContain("color: var(--color-warning-text)");
    expect(ruleBody(libraryCss, ".card-status-danger")).toContain("color: var(--color-danger)");
  });

  it("plantilla_sin_scroll_horizontal", () => {
    const body = ruleBody(libraryCss, ".library-detail pre");
    expect(body).toContain("white-space: pre-wrap");
    expect(body).toContain("overflow-wrap: anywhere");
  });

  it("panel_superpuesto", () => {
    const drawer = ruleBody(libraryCss, ".library-drawer");
    for (const declaration of [
      "position: absolute",
      "inset-block: 0",
      "inset-inline-end: 0",
      "width: min(30rem, 100%)",
      "overflow-y: auto",
      "padding: var(--space-6)",
    ]) {
      expect(drawer).toContain(declaration);
    }
    const scrim = ruleBody(libraryCss, ".drawer-scrim");
    expect(scrim).toContain("position: absolute");
    expect(scrim).toContain("inset: 0");
    const zIndex = (body: string) => Number(/z-index:\s*(\d+)/.exec(body)?.[1]);
    expect(zIndex(scrim)).toBe(1);
    expect(zIndex(drawer)).toBe(2);
  });

  it("biblioteca_sin_scroll_exterior", () => {
    expect(ruleBody(libraryCss, "main:has(> .library)")).toContain("overflow: hidden");
    const library = ruleBody(libraryCss, ".library");
    for (const declaration of ["position: relative", "height: 100%", "min-height: 0"]) {
      expect(library).toContain(declaration);
    }
    const content = ruleBody(libraryCss, ".library-content");
    for (const declaration of ["height: 100%", "min-height: 0", "isolation: isolate"]) {
      expect(content).toContain(declaration);
    }
  });

  it("scroll_solo_en_la_rejilla", () => {
    const body = ruleBody(libraryCss, ".library-scroll");
    for (const declaration of [
      "min-height: 0",
      "overflow-y: auto",
      "scrollbar-gutter: stable",
      "padding: var(--focus-ring-space)",
    ]) {
      expect(body).toContain(declaration);
    }
  });

  it("biblioteca_overflow_acotado", () => {
    expect(selectorsDeclaringOverflow(libraryCss)).toEqual([".library-drawer", ".library-scroll", "main:has(> .library)"]);
  });

  it("botones_de_herramientas_tactiles", () => {
    expect(ruleBody(libraryCss, ".import-panel button")).toContain("min-height: 44px");
    expect(ruleBody(settingsCss, ".models-dir button")).toContain("min-height: 44px");
  });

  it("biblioteca_css_sin_directorio", () => {
    for (const selector of [".models-dir", ".models-dir button", ".models-dir-path", ".models-dir-note"]) {
      expect(ruleBody(libraryCss, selector)).toBe("");
    }
  });

  it("ruta_del_directorio_parte_lineas", () => {
    const body = ruleBody(settingsCss, ".models-dir-path");
    expect(body).toContain("font-family: var(--font-mono)");
    expect(body).toContain("overflow-wrap: anywhere");
  });

  it("biblioteca_reglas_clave_no_se_pisan", () => {
    const selectors = ruleSelectors(libraryCss);
    for (const key of [".library-grid", ".card-open::after", ".library-drawer"]) {
      expect(selectors.filter((selector) => selector === key)).toHaveLength(1);
    }
  });

  it("panel_reserva_el_anillo", () => {
    const ringSpace = declaredPx(appCss, "focus-ring-width") + declaredPx(appCss, "focus-ring-offset");
    const token = /(?:^|[\s;])padding:\s*var\(--(space-\d)\)/.exec(ruleBody(libraryCss, ".library-drawer"));
    const padding = declaredPx(appCss, token?.[1] ?? "");
    expect(padding).toBe(24);
    expect(padding).toBeGreaterThanOrEqual(ringSpace);
  });
});

describe("consola de Ejecutar", () => {
  const run = containerBlock(runCss);

  it("consola_css_sin_outline", () => {
    expect(runCss).not.toMatch(/\boutline(-offset)?\s*:/);
  });

  it("consola_ocupa_la_altura", () => {
    const body = ruleBody(run.rest, ".log-console");
    for (const declaration of ["flex: 1 1 auto", "min-height: 0", "overflow-y: auto", "background: var(--color-bg)"]) {
      expect(body).toContain(declaration);
    }
    expect(body).not.toContain("max-height");
  });

  it("niveles_de_log_con_tokens", () => {
    expect(ruleBody(run.rest, ".log-line.log-error")).toContain("color: var(--color-danger)");
    expect(ruleBody(run.rest, ".log-line.log-warning")).toContain("color: var(--color-warning-text)");
    expect(ruleBody(run.rest, ".log-line.stderr")).toBe("");
  });

  it("contraste_niveles_de_log", () => {
    for (const text of ["color-danger", "color-warning-text"]) {
      expect(contrastRatio(tokens[text], tokens["color-bg"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("consola_tactil", () => {
    expect(ruleBody(run.rest, ".log-toolbar button, .log-toolbar label")).toContain("min-height: 44px");
  });

  it("app_css_sin_reglas_de_consola", () => {
    expect(ruleBody(appTopLevel, ".log-console")).toBe("");
    expect(ruleBody(appTopLevel, ".log-line")).toBe("");
    expect(ruleBody(appTopLevel, ".log-line.stderr")).toBe("");
  });
});

describe("barra superior de Ejecutar", () => {
  const run = containerBlock(runCss);

  it("barra_tactil", () => {
    expect(ruleBody(run.rest, ".run-actions button, .endpoint-box button")).toContain("min-height: 44px");
  });

  it("barra_envuelve", () => {
    const bar = ruleBody(run.rest, ".run-bar");
    for (const declaration of ["display: flex", "flex-wrap: wrap", "background: var(--color-surface)"]) {
      expect(bar).toContain(declaration);
    }
    expect(ruleBody(run.rest, ".run-actions")).toContain("margin-inline-start: auto");
  });

  it("tonos_de_estado_con_tokens", () => {
    const expected: Record<string, string> = {
      ".run-status-neutral": "var(--color-text-muted)",
      ".run-status-busy": "var(--color-warning-text)",
      ".run-status-success": "var(--color-success-text)",
      ".run-status-error": "var(--color-danger)",
    };
    for (const [selector, token] of Object.entries(expected)) {
      expect(ruleBody(run.rest, selector)).toContain(`color: ${token}`);
    }
  });

  it("app_css_sin_variantes_de_insignia_de_ejecutar", () => {
    for (const selector of [".badge-success", ".badge-busy", ".badge-error"]) {
      expect(ruleBody(appTopLevel, selector)).toBe("");
    }
    expect(ruleBody(appTopLevel, ".badge")).not.toBe("");
    expect(ruleBody(appTopLevel, ".error-message")).toContain("white-space: pre-wrap");
  });
});

describe("bandas de Ejecutar", () => {
  const run = containerBlock(runCss);

  it("contraste_banda_de_ejecutar", () => {
    const background =
      /background:\s*color-mix\(in srgb, var\(--color-danger\) (\d+)%, var\(--color-surface\)\)/.exec(
        ruleBody(run.rest, ".run-alert"),
      );
    expect(background).not.toBeNull();
    const mixed = mixSrgb(tokens["color-danger"], tokens["color-surface"], Number(background?.[1]));
    expect(contrastRatio(tokens["color-danger"], mixed)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokens["color-text"], mixed)).toBeGreaterThanOrEqual(4.5);
  });

  it("banda_tactil", () => {
    expect(ruleBody(run.rest, ".run-alert button")).toContain("min-height: 44px");
  });
});

describe("panel de perfil de Ejecutar", () => {
  const run = containerBlock(runCss);

  it("perfil_tactil", () => {
    expect(ruleBody(run.rest, ".run-profile-header button, .run-profile button[type=\"submit\"]")).toContain(
      "min-height: 44px",
    );
  });

  it("filas_de_perfil_en_rejilla", () => {
    expect(ruleBody(run.rest, ".profile-row")).toContain("display: grid");
    expect(ruleBody(run.rest, ".profile-row .field-error")).toContain("grid-column: 1 / -1");
  });

  it("numero_extra_en_la_columna_del_control", () => {
    expect(ruleBody(run.rest, ".profile-row .profile-number")).toContain("grid-column: 2");
  });

  it("app_css_sin_campos", () => {
    expect(ruleBody(appTopLevel, ".field")).toBe("");
    expect(ruleBody(appTopLevel, ".field label")).toBe("");
    expect(ruleBody(appTopLevel, ".field-error")).toBe("");
  });
});

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function ruleSelectors(css: string): string[] {
  return [...withoutComments(css).matchAll(/([^{}]*)\{/g)]
    .map(([, prelude]) => prelude.trim())
    .filter((prelude) => !prelude.startsWith("@"))
    .flatMap((prelude) => prelude.split(",").map(normalizeSpaces));
}

function selectorsDeclaringOverflow(css: string): string[] {
  return [...withoutComments(css).matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, , body]) => /\boverflow(-[xy])?\s*:/.test(body))
    .flatMap(([, selectors]) => selectors.split(",").map(normalizeSpaces))
    .sort();
}

describe("ruleSelectors", () => {
  it("rule_selectors_entra_en_at_rules", () => {
    const css = "@container c (max-width: 1rem) { nav { a: b; } .x { c: d; } } .y { e: f; }";
    expect(ruleSelectors(css)).toEqual(["nav", ".x", ".y"]);
  });

  it("rule_selectors_entra_en_media", () => {
    expect(ruleSelectors("@media (min-width: 1px) { .a, .b { c: d; } }")).toEqual([".a", ".b"]);
  });

  it("rule_selectors_sin_comentarios", () => {
    expect(ruleSelectors("/* nota */ .library-grid { a: b; }")).toEqual([".library-grid"]);
  });
});

describe("desplegable de conversaciones", () => {
  it("nav_history_css_sin_hex_y_overflow_acotado", () => {
    expect(navHistoryCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(selectorsDeclaringOverflow(navHistoryCss)).toEqual([".history-title", ".nav-conversations"]);
  });

  it("nav_history_css_no_redefine_el_sidebar", () => {
    const selectors = ruleSelectors(navHistoryCss);
    for (const selector of ["nav", "nav button", ".shell", "main"]) {
      expect(selectors).not.toContain(selector);
    }
    expect(navHistoryCss).not.toContain("width: 12rem");
  });

  it("nav_history_css_lista_acotada", () => {
    const list = ruleBody(navHistoryCss, ".nav-conversations");
    expect(list).toContain("max-height: 40vh");
    expect(list).toContain("overflow-y: auto");
  });

  it("nav_history_css_tactil_y_recorte", () => {
    const toggle = ruleBody(navHistoryCss, ".nav-chat-toggle");
    expect(toggle).toContain("min-height: 44px");
    expect(toggle).toContain("width: 2.75rem");
    const title = ruleBody(navHistoryCss, ".history-title");
    expect(title).toContain("text-overflow: ellipsis");
    expect(title).toContain("white-space: nowrap");
  });
});

describe("disposición de Ejecutar", () => {
  const run = containerBlock(runCss);

  it("ejecutar_sin_scroll_exterior", () => {
    expect(ruleBody(run.rest, "main:has(> .run)")).toContain("overflow: hidden");
    const view = ruleBody(run.rest, ".run");
    for (const declaration of ["display: flex", "flex-direction: column", "height: 100%", "min-height: 0"]) {
      expect(view).toContain(declaration);
    }
    const body = ruleBody(run.rest, ".run-body");
    for (const declaration of ["flex-wrap: nowrap", "min-height: 0", "gap: var(--space-6)"]) {
      expect(body).toContain(declaration);
    }
    expect(body).not.toContain("align-items");
  });

  it("tonos_de_estado_unicos", () => {
    const selectors = ruleSelectors(run.rest);
    for (const tone of ["neutral", "busy", "success", "error"]) {
      const selector = `.run-status-${tone}`;
      expect(selectors.filter((candidate) => candidate === selector)).toHaveLength(1);
    }
  });

  it("contraste_pildora_de_estado", () => {
    const percent = /color-mix\(in srgb, currentColor (\d+)%, transparent\)/.exec(ruleBody(run.rest, ".run-status"));
    expect(percent).not.toBeNull();
    for (const token of ["color-text-muted", "color-warning-text", "color-success-text", "color-danger"]) {
      const mixed = mixSrgb(tokens[token], tokens["color-surface"], Number(percent?.[1]));
      expect(contrastRatio(tokens[token], mixed)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("ejecutar_punto_de_apilado", () => {
    const consoleBasis = flexBasisRem(ruleBody(run.rest, ".run-console"), "flex");
    const profileBasis = flexBasisRem(ruleBody(run.rest, ".run-profile"), "flex");
    const gap = declaredPx(appCss, "space-6") / 16;
    expect(run.maxWidthRem).toBe(consoleBasis + profileBasis + gap);
  });

  it("ejecutar_apilado_un_solo_scroll", () => {
    const body = ruleBody(run.content, ".run-body");
    expect(body).toContain("flex-direction: column");
    expect(body).toContain("overflow-y: auto");
    expect(body).toContain("scrollbar-gutter: stable");
    expect(ruleBody(run.content, ".run-console, .run-profile")).toContain("flex: 0 0 auto");
    expect(ruleBody(run.content, ".run-profile")).toContain("overflow: visible");
    expect(ruleBody(run.content, ".log-console")).toContain("height: 20rem");
  });

  it("ejecutar_overflow_acotado", () => {
    expect(selectorsDeclaringOverflow(run.rest)).toEqual([".log-console", ".run-profile", "main:has(> .run)"]);
  });

  it("ejecutar_reglas_clave_no_se_pisan", () => {
    const selectors = ruleSelectors(run.rest);
    for (const selector of [".run-body", ".log-console", ".run-profile"]) {
      expect(selectors.filter((candidate) => candidate === selector)).toHaveLength(1);
    }
    const afterBlock = runCss.slice(runCss.indexOf(run.content) + run.content.length);
    for (const selector of [".run-body", ".run-console", ".run-profile", ".log-console"]) {
      expect(afterBlock).not.toContain(selector);
    }
  });

  it("ejecutar_no_toca_el_sidebar", () => {
    const selectors = ruleSelectors(runCss);
    for (const selector of ["nav", ".shell", "main"]) {
      expect(selectors).not.toContain(selector);
    }
    expect(runCss).not.toMatch(/\bnav\b/);
    expect(runCss).not.toContain(".shell");
    expect(runCss).not.toMatch(/\bmain\s*\{/);
  });
});

describe("columna de chat", () => {
  const chat = containerBlock(chatCss);

  it("chat_sin_scroll_exterior", () => {
    const outer = ruleBody(chat.rest, "main:has(> .chat)");
    expect(outer).toContain("overflow: hidden");
    expect(outer).toContain("padding: 0");
    const view = ruleBody(chat.rest, ".chat");
    for (const declaration of ["display: flex", "gap: 0", "height: 100%", "min-height: 0"]) {
      expect(view).toContain(declaration);
    }
    const main = ruleBody(chat.rest, ".chat-main");
    for (const declaration of ["flex: 1 1 24rem", "gap: 0", "min-width: 0", "min-height: 0"]) {
      expect(main).toContain(declaration);
    }
    const list = ruleBody(chat.rest, ".message-list");
    expect(list).toContain("overflow-y: auto");
    expect(list).toContain("min-height: 0");
    expect(list).not.toContain("max-height");
  });

  it("chat_punto_de_apilado", () => {
    const mainBasis = flexBasisRem(ruleBody(chat.rest, ".chat-main"), "flex");
    const inspectorBasis = flexBasisRem(ruleBody(chat.rest, ".chat-inspector"), "flex");
    expect(ruleBody(chat.rest, ".chat")).toContain("gap: 0");
    expect(chat.maxWidthRem).toBe(mainBasis + inspectorBasis);
    expect(chat.maxWidthRem).toBe(42.75);
  });

  it("chat_apilado_un_solo_scroll", () => {
    const view = ruleBody(chat.content, ".chat");
    expect(view).toContain("flex-direction: column");
    expect(view).toContain("overflow-y: auto");
    expect(ruleBody(chat.content, ".chat-main, .chat-inspector")).toContain("flex: 0 0 auto");
    const inspector = ruleBody(chat.content, ".chat-inspector");
    expect(inspector).toContain("overflow: visible");
    expect(inspector).toContain("border-left: 0");
    expect(inspector).toContain("border-top: 1px solid var(--color-border)");
    expect(ruleBody(chat.content, ".message-list")).toContain("height: 24rem");
  });

  it("chat_inspector_fijo", () => {
    expect(ruleBody(chat.rest, ".chat-inspector")).toContain("flex: 0 0 18.75rem");
  });

  it("chat_overflow_acotado", () => {
    expect(selectorsDeclaringOverflow(chat.rest)).toEqual([
      ".chat-inspector",
      ".markdown pre",
      ".message-list",
      "main:has(> .chat)",
    ]);
  });

  it("chat_reglas_clave_no_se_pisan", () => {
    const selectors = ruleSelectors(chat.rest);
    for (const selector of [".chat", ".chat-main", ".chat-inspector", ".message-list"]) {
      expect(selectors.filter((candidate) => candidate === selector)).toHaveLength(1);
    }
    const afterBlock = chatCss.slice(chatCss.indexOf(chat.content) + chat.content.length);
    for (const selector of [".chat", ".chat-main", ".chat-inspector", ".message-list"]) {
      expect(afterBlock).not.toContain(selector);
    }
  });

  it("chat_no_toca_el_sidebar", () => {
    const selectors = ruleSelectors(chatCss);
    for (const selector of ["nav", ".shell", "main"]) {
      expect(selectors).not.toContain(selector);
    }
    expect(chatCss).not.toMatch(/\bnav\b/);
    expect(chatCss).not.toContain(".shell");
    expect(chatCss).not.toMatch(/(?<![-\w])main\s*\{/);
  });

  it("tonos_de_estado_del_chat", () => {
    const tones = {
      ".chat-status-neutral": "var(--color-text-muted)",
      ".chat-status-busy": "var(--color-warning-text)",
      ".chat-status-success": "var(--color-success-text)",
      ".chat-status-error": "var(--color-danger)",
    };
    for (const [selector, color] of Object.entries(tones)) {
      expect(ruleBody(chat.rest, selector)).toContain(`color: ${color}`);
    }
  });

  it("barra_de_contexto_con_tokens", () => {
    expect(ruleBody(chat.rest, ".context-bar::-webkit-progress-value")).toContain("var(--color-accent)");
    expect(ruleBody(chat.rest, ".context-bar-warn::-webkit-progress-value")).toContain("var(--color-warning)");
    expect(ruleBody(chat.rest, ".context-bar")).toContain("appearance: none");
  });

  it("deslizadores_con_acento", () => {
    expect(ruleBody(chat.rest, '.chat-inspector input[type="range"]')).toContain(
      "accent-color: var(--color-accent)",
    );
  });

  it("chat_sin_regla_transitoria_de_prompt", () => {
    expect(chatCss).not.toContain(".system-prompt");
  });

  it("chat_tactil", () => {
    expect(ruleBody(chat.rest, ".chat-header button")).toContain("min-height: 44px");
    const send = ruleBody(chat.rest, ".chat-send");
    expect(send).toContain("width: 44px");
    expect(send).toContain("height: 44px");
  });

  it("contraste_error_de_mensaje", () => {
    const background =
      /background:\s*color-mix\(in srgb, var\(--color-danger\) (\d+)%, var\(--color-surface\)\)/.exec(
        ruleBody(chat.rest, ".message-error"),
      );
    expect(background).not.toBeNull();
    const mixed = mixSrgb(tokens["color-danger"], tokens["color-surface"], Number(background?.[1]));
    expect(contrastRatio(tokens["color-danger"], mixed)).toBeGreaterThanOrEqual(4.5);
  });

  it("contraste_insignia_de_mensaje", () => {
    expect(ruleBody(chat.rest, ".message-badge")).toContain("color: var(--color-warning-text)");
    const percent = /color-mix\(in srgb, currentColor (\d+)%, transparent\)/.exec(ruleBody(appTopLevel, ".badge"));
    expect(percent).not.toBeNull();
    const mixed = mixSrgb(tokens["color-warning-text"], tokens["color-surface"], Number(percent?.[1]));
    expect(contrastRatio(tokens["color-warning-text"], mixed)).toBeGreaterThanOrEqual(4.5);
  });

  it("app_css_sin_reglas_de_chat", () => {
    for (const selector of [".message-list", ".message", ".composer", ".markdown", ".system-prompt textarea"]) {
      expect(ruleBody(appTopLevel, selector)).toBe("");
    }
    for (const selector of [".badge", ".error-message", ".align-left"]) {
      expect(ruleBody(appTopLevel, selector)).not.toBe("");
    }
  });

  it("chat_css_sin_outline", () => {
    expect(chatCss).not.toMatch(/\boutline(-offset)?\s*:/);
  });
});

describe("ajuste visual del chat a la maqueta", () => {
  const chat = containerBlock(chatCss);
  const body = (selector: string) => ruleBody(chat.rest, selector);
  const inspectorMix = () =>
    /background: color-mix\(in srgb, var\(--color-surface\) (\d+)%, var\(--color-bg\)\)/.exec(
      body(".chat-inspector"),
    );

  it("inspector_columna_a_altura_completa", () => {
    expect(body(".chat-inspector")).toContain("border-left: 1px solid var(--color-border)");
    expect(inspectorMix()).not.toBeNull();
    expect(body(".chat-inspector")).not.toContain("border-radius");
  });

  it("contraste_sobre_el_inspector", () => {
    const background = mixSrgb(tokens["color-surface"], tokens["color-bg"], Number(inspectorMix()?.[1]));
    for (const text of ["color-text", "color-text-muted", "color-accent"]) {
      expect(contrastRatio(tokens[text], background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("secciones_del_inspector_en_columna", () => {
    const section = body(".chat-inspector > section");
    for (const declaration of ["display: flex", "flex-direction: column", "gap: var(--space-2)"]) {
      expect(section).toContain(declaration);
    }
  });

  it("titulos_de_inspector_en_mayusculas", () => {
    const title = body(".inspector-title");
    for (const declaration of [
      "text-transform: uppercase",
      "letter-spacing: 0.08em",
      "font-size: 0.75rem",
      "color: var(--color-text-muted)",
    ]) {
      expect(title).toContain(declaration);
    }
  });

  it("estado_del_modelo_sin_pildora", () => {
    expect(body(".chat-status")).not.toContain("background");
    expect(body(".chat-status")).not.toContain("padding");
    expect(body(".chat-status::before")).toContain("background: currentColor");
  });

  it("fichero_del_modelo_en_bloque", () => {
    const file = body(".chat-model-file");
    for (const declaration of ["display: block", "font-family: var(--font-mono)", "overflow-wrap: anywhere"]) {
      expect(file).toContain(declaration);
    }
  });

  it("enlaces_del_inspector_subrayados", () => {
    const link = body(".chat-inspector .link-button");
    for (const declaration of ["text-decoration: underline", "align-self: flex-start", "padding: 0"]) {
      expect(link).toContain(declaration);
    }
    expect(link).not.toContain("min-height");
  });

  it("barra_de_contexto_redondeada", () => {
    expect(body(".context-bar")).toContain("height: 6px");
    for (const selector of [".context-bar", ".context-bar::-webkit-progress-bar", ".context-bar::-webkit-progress-value"]) {
      expect(body(selector)).toContain("border-radius: 999px");
    }
  });

  it("campos_de_texto_del_chat", () => {
    const field = body(".composer textarea, .chat-inspector textarea");
    for (const declaration of [
      "background: var(--color-surface)",
      "border: 1px solid var(--color-border-strong)",
      "border-radius: var(--radius-md)",
      "padding: var(--space-3)",
      "color: var(--color-text)",
      "font: inherit",
    ]) {
      expect(field).toContain(declaration);
    }
  });

  it("campos_de_texto_con_foco_de_acento", () => {
    expect(body(".composer textarea:focus-visible, .chat-inspector textarea:focus-visible")).toContain(
      "border-color: var(--color-accent)",
    );
    expect(body(".composer textarea::placeholder")).toContain("color: var(--color-text-muted)");
  });

  it("valores_de_muestreo_discretos", () => {
    const value = body(".sampling-value");
    for (const declaration of ["color: var(--color-text-muted)", "font-family: var(--font-mono)", "font-size: 0.8125rem"]) {
      expect(value).toContain(declaration);
    }
  });

  it("cabecera_compacta_con_separador", () => {
    expect(body(".chat-header")).toContain("padding: var(--space-3) var(--space-6)");
    expect(body(".chat-header")).toContain("border-bottom: 1px solid var(--color-border)");
    expect(body(".chat-header h1")).toContain("font-size: 1.125rem");
    expect(body(".chat-header h1")).toContain("margin: 0");
  });

  it("compositor_con_separador", () => {
    expect(body(".composer")).toContain("padding: var(--space-3) var(--space-6) var(--space-5)");
    expect(body(".composer")).toContain("border-top: 1px solid var(--color-border)");
  });

  it("mensajes_como_la_maqueta", () => {
    expect(body(".message-list")).toContain("padding: var(--space-6)");
    expect(body(".message")).toContain("border-radius: var(--radius-lg)");
    expect(body(".message-assistant")).toContain("padding: var(--space-4)");
    expect(body(".message-user")).toContain("max-width: 70%");
    expect(body(".message-user")).toContain("border: 1px solid var(--color-border-strong)");
    expect(body(".message-badge")).toContain("border-radius: var(--radius-sm)");
  });
});

describe("disposición de Ajustes", () => {
  const settings = containerBlock(settingsCss);

  it("ajustes_sin_scroll_exterior", () => {
    const main = ruleBody(settings.rest, "main:has(> .settings)");
    expect(main).toContain("overflow: hidden");
    expect(main).toContain("padding: 0");
    const view = ruleBody(settings.rest, ".settings");
    for (const declaration of ["display: flex", "height: 100%", "min-height: 0"]) {
      expect(view).toContain(declaration);
    }
    const sidebar = ruleBody(settings.rest, ".settings-sidebar");
    expect(sidebar).toContain("flex: 0 0 15rem");
    expect(sidebar).toContain("border-right: 1px solid var(--color-border)");
    const panel = ruleBody(settings.rest, ".settings-panel");
    for (const declaration of ["flex: 1 1 24rem", "min-width: 0", "overflow-y: auto"]) {
      expect(panel).toContain(declaration);
    }
  });

  it("ajustes_punto_de_apilado", () => {
    const sidebarBasis = flexBasisRem(ruleBody(settings.rest, ".settings-sidebar"), "flex");
    const panelBasis = flexBasisRem(ruleBody(settings.rest, ".settings-panel"), "flex");
    expect(settings.maxWidthRem).toBe(sidebarBasis + panelBasis);
    expect(settings.maxWidthRem).toBe(39);
    expect(ruleBody(settings.rest, ".settings")).not.toContain("gap");
  });

  it("ajustes_apilado_un_solo_scroll", () => {
    const view = ruleBody(settings.content, ".settings");
    expect(view).toContain("flex-direction: column");
    expect(view).toContain("overflow-y: auto");
    const sidebar = ruleBody(settings.content, ".settings-sidebar");
    for (const declaration of [
      "flex: 0 0 auto",
      "overflow: visible",
      "border-right: 0",
      "border-bottom: 1px solid var(--color-border)",
    ]) {
      expect(sidebar).toContain(declaration);
    }
    const nav = ruleBody(settings.content, ".settings-nav");
    expect(nav).toContain("flex-direction: row");
    expect(nav).toContain("flex-wrap: wrap");
    const panel = ruleBody(settings.content, ".settings-panel");
    expect(panel).toContain("flex: 0 0 auto");
    expect(panel).toContain("overflow: visible");
  });

  it("ajustes_overflow_acotado", () => {
    expect(selectorsDeclaringOverflow(settings.rest)).toEqual([
      ".settings-panel",
      ".settings-sidebar",
      "main:has(> .settings)",
    ]);
  });

  it("ajustes_reglas_clave_no_se_pisan", () => {
    const selectors = ruleSelectors(settings.rest);
    const keys = [".settings", ".settings-sidebar", ".settings-nav", ".settings-panel"];
    for (const selector of keys) {
      expect(selectors.filter((candidate) => candidate === selector)).toHaveLength(1);
    }
    const afterBlock = settingsCss.slice(settingsCss.indexOf(settings.content) + settings.content.length);
    for (const selector of keys) {
      expect(afterBlock).not.toContain(selector);
    }
  });

  it("ajustes_no_toca_el_sidebar", () => {
    const selectors = ruleSelectors(settingsCss);
    for (const selector of ["nav", "nav button", ".shell", "main"]) {
      expect(selectors).not.toContain(selector);
    }
    expect(settingsCss).not.toMatch(/\bmain\s*\{/);
    expect(settingsCss).not.toContain(".shell");
  });

  it("subnavegacion_anula_el_nav_global", () => {
    const nav = ruleBody(settings.rest, ".settings-nav");
    for (const declaration of ["width: auto", "padding: 0", "border-right: 0", "background: none"]) {
      expect(nav).toContain(declaration);
    }
  });

  it("subnavegacion_activa_y_tactil", () => {
    const button = ruleBody(settings.rest, ".settings-nav button");
    expect(button).toContain("min-height: 44px");
    expect(button).toContain("color: var(--color-text-muted)");
    const active = ruleBody(settings.rest, '.settings-nav button[aria-current="page"]');
    for (const declaration of ["background: var(--color-surface)", "color: var(--color-text)", "font-weight: 600"]) {
      expect(active).toContain(declaration);
    }
  });

  it("seccion_oculta_de_verdad", () => {
    const section = ruleBody(settings.rest, ".settings-section");
    expect(section).toContain("max-width: 40rem");
    expect(section).not.toContain("display");
    expect(ruleBody(settings.rest, ".settings-section[hidden]")).toContain("display: none");
  });

  it("ajustes_css_sin_outline", () => {
    expect(settingsCss).not.toMatch(/\boutline(-offset)?\s*:/);
  });

  it("ajustes_clases_con_prefijo", () => {
    const classes = ruleSelectors(settingsCss).flatMap((selector) =>
      [...selector.matchAll(/\.([a-z][\w-]*)/g)].map((match) => match[1]),
    );
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.filter((name) => !/^(settings(-|$)|models-dir)/.test(name))).toEqual([]);
  });

  it("visually_hidden_en_app_css", () => {
    const hidden = ruleBody(appTopLevel, ".visually-hidden");
    for (const declaration of ["position: absolute", "width: 1px", "height: 1px", "clip-path: inset(50%)"]) {
      expect(hidden).toContain(declaration);
    }
    expect(hidden).not.toContain("overflow");
    expect(ruleBody(chatCss, ".visually-hidden")).toBe("");
  });

  it("contraste_textos_de_ajustes", () => {
    for (const text of ["color-text", "color-text-muted"]) {
      for (const base of ["color-surface", "color-bg"]) {
        expect(contrastRatio(tokens[text], tokens[base])).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("puntos_con_tokens", () => {
    const dot = ruleBody(settings.rest, ".settings-dot");
    for (const declaration of ["width: 8px", "height: 8px", "border-radius: 50%", "background: currentColor"]) {
      expect(dot).toContain(declaration);
    }
    const tones = {
      success: "--color-success",
      warning: "--color-warning",
      danger: "--color-danger",
      neutral: "--color-text-muted",
    };
    for (const [tone, token] of Object.entries(tones)) {
      expect(ruleBody(settings.rest, `.settings-dot-${tone}`)).toContain(`color: var(${token})`);
    }
  });

  it("contraste_puntos_de_estado", () => {
    for (const dot of ["color-success", "color-warning", "color-danger", "color-text-muted"]) {
      for (const base of ["color-bg", "color-surface"]) {
        expect(contrastRatio(tokens[dot], tokens[base])).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("tarjetas_de_backend_en_rejilla", () => {
    const grid = ruleBody(settings.rest, ".settings-backend-grid");
    expect(grid).toContain("display: grid");
    expect(grid).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(ruleBody(settings.content, ".settings-backend-grid")).toContain("grid-template-columns: 1fr");
  });

  it("tarjeta_de_backend_marcada_y_con_foco", () => {
    expect(ruleBody(settings.rest, ".settings-backend-card")).toContain("min-height: 44px");
    const checked = ruleBody(settings.rest, ".settings-backend-card:has(input:checked)");
    expect(checked).toContain("border-color: var(--color-accent)");
    expect(checked).toMatch(/background: color-mix\(in srgb, var\(--color-accent\) \d+%, var\(--color-surface\)\)/);
    expect(ruleBody(settings.rest, ".settings-backend-card:has(input:focus-visible)")).toContain(
      "border-color: var(--color-accent)",
    );
  });

  it("contraste_tarjeta_de_backend_marcada", () => {
    const checked = ruleBody(settings.rest, ".settings-backend-card:has(input:checked)");
    const percent = Number(/var\(--color-accent\) (\d+)%/.exec(checked)?.[1]);
    expect(percent).toBeGreaterThan(0);
    const mixed = mixSrgb(tokens["color-accent"], tokens["color-surface"], percent);
    for (const text of ["color-text", "color-text-muted"]) {
      expect(contrastRatio(tokens[text], mixed)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("tarjeta_de_ajustes_con_tokens", () => {
    const card = ruleBody(settings.rest, ".settings-card");
    for (const declaration of [
      "background: var(--color-surface)",
      "border: 1px solid var(--color-border)",
      "border-radius: var(--radius-md)",
      "flex-wrap: wrap",
    ]) {
      expect(card).toContain(declaration);
    }
  });

  it("pie_separado_por_borde", () => {
    expect(ruleBody(settings.rest, ".settings-external")).toContain("border-top: 1px solid var(--color-border)");
  });

  it("chips_en_monoespaciada", () => {
    const chip = ruleBody(settings.rest, ".settings-chip");
    expect(chip).toContain("font-family: var(--font-mono)");
    expect(chip).toContain("border-radius: var(--radius-sm)");
  });

  it("boton_de_peligro_con_contraste", () => {
    expect(ruleBody(settings.rest, ".settings-danger-button")).toContain("color: var(--color-danger)");
    for (const base of ["color-surface", "color-bg"]) {
      expect(contrastRatio(tokens["color-danger"], tokens[base])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("campo_de_token_tactil", () => {
    const input = ruleBody(settings.rest, ".settings-token-row input");
    expect(input).toContain("min-height: 44px");
    expect(input).toContain("background: var(--color-surface)");
    expect(input).toContain("border: 1px solid var(--color-border-strong)");
    expect(input).toContain("border-radius: var(--radius-sm)");
    expect(input).toContain("flex: 1 1 14rem");
    expect(ruleBody(settings.rest, ".settings-token-row")).toContain("flex-wrap: wrap");
  });

  it("ajustes_botones_y_cabeceras", () => {
    expect(ruleBody(settings.rest, ".settings-panel button")).toContain("min-height: 44px");
    const title = ruleBody(settings.rest, ".settings-sidebar h1");
    expect(title).toContain("font-size: 1.125rem");
    expect(title).toContain("font-weight: 600");
    expect(ruleBody(settings.rest, ".settings-section-header h2")).toContain("font-size: 1.25rem");
    expect(ruleBody(settings.rest, ".settings-section-description")).toContain("color: var(--color-text-muted)");
  });
});
