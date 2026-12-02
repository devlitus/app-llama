import { describe, expect, it } from "vitest";
import appCss from "./app.css?raw";
import exploreCss from "./lib/hf/explore.css?raw";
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
      expect(appCss).toContain(`--${name}: ${value};`);
    }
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
});
