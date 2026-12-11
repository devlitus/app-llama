import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

function parse(markdown: string): Document {
  return new DOMParser().parseFromString(renderMarkdown(markdown), "text/html");
}

function hrefs(doc: Document): string[] {
  return [...doc.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
}

function expectNoDangerousHref(doc: Document): void {
  for (const href of hrefs(doc)) {
    expect(href).not.toMatch(/^\s*(javascript|data|vbscript|file):/i);
  }
}

describe("renderMarkdown", () => {
  it("escapa_etiqueta_script", () => {
    const doc = parse("<script>alert(1)</script>");
    expect(doc.querySelector("script")).toBeNull();
    expect(doc.body.textContent).toContain("<script>alert(1)</script>");
  });

  it("escapa_img_onerror", () => {
    const doc = parse("<img src=x onerror=alert(1)>");
    expect(doc.querySelector("img")).toBeNull();
    expect(doc.querySelector("[onerror]")).toBeNull();
    for (const el of doc.querySelectorAll("*")) {
      expect([...el.attributes].some((a) => a.name.startsWith("on"))).toBe(false);
    }
  });

  it("bloquea_enlace_javascript", () => {
    const doc = parse("[x](javascript:alert(1))");
    expectNoDangerousHref(doc);
    expect(doc.querySelector("a")).toBeNull();
  });

  it("bloquea_enlace_javascript_ofuscado", () => {
    for (const input of ["[x](JaVaScRiPt:alert(1))", "[x](java&#x09;script:alert(1))"]) {
      const doc = parse(input);
      expectNoDangerousHref(doc);
      expect(doc.querySelector("a")).toBeNull();
    }
  });

  it("bloquea_enlaces_data_y_vbscript", () => {
    for (const input of ["[x](data:text/html,<b>)", "[x](vbscript:msgbox)"]) {
      const doc = parse(input);
      expectNoDangerousHref(doc);
      expect(doc.querySelector("a")).toBeNull();
    }
  });

  it("bloquea_enlace_file", () => {
    const doc = parse("[x](file:///etc/passwd)");
    expectNoDangerousHref(doc);
    expect(doc.querySelector("a")).toBeNull();
  });

  it("no_renderiza_imagenes", () => {
    const doc = parse("![a](https://e.com/i.png)");
    expect(doc.querySelector("img")).toBeNull();
    expect(doc.body.textContent).toContain("imagen: a");
  });

  it("escapa_iframe_crudo", () => {
    const doc = parse('<iframe src="https://e.com">');
    expect(doc.querySelector("iframe")).toBeNull();
  });

  it("bloquea_ruta_relativa_al_protocolo", () => {
    expect(renderMarkdown("[x](//evil.com)")).not.toContain("<a");
  });

  it("permite_enlace_con_espacio_codificado", () => {
    expect(renderMarkdown("[x](https://e.com/a%20b)")).toContain(
      '<a href="https://e.com/a%20b" rel="noopener noreferrer">x</a>',
    );
  });

  it("bloquea_autolink_javascript", () => {
    expect(renderMarkdown("<javascript:alert(1)>")).not.toContain("<a");
  });

  it("rechaza_enlace_con_escape_invalido", () => {
    expect(renderMarkdown("[x](https://e.com/%FF)")).not.toContain("<a");
  });

  it("permite_enlace_https_con_rel", () => {
    const link = parse("[x](https://e.com)").querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://e.com");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("renderiza_bloque_de_codigo", () => {
    const code = parse("```rust\nfn a(){}\n```").querySelector("pre > code");
    expect(code?.getAttribute("class")).toBe("language-rust");
    expect(code?.textContent).toBe("fn a(){}\n");
  });

  it("renderiza_formato_y_listas", () => {
    const doc = parse("**a** _b_\n\n- c\n- d");
    expect(doc.querySelector("strong")?.textContent).toBe("a");
    expect(doc.querySelector("em")?.textContent).toBe("b");
    expect(doc.querySelectorAll("ul > li")).toHaveLength(2);
  });

  it("renderiza_tabla", () => {
    const doc = parse("| a | b |\n| --- | --- |\n| 1 | 2 |");
    expect(doc.querySelector("table")).not.toBeNull();
    expect(doc.querySelectorAll("th")).toHaveLength(2);
  });

  it("tabla_alineada_sin_style_en_linea", () => {
    const doc = parse("| a | b |\n| :--- | ---: |\n| 1 | 2 |");
    expect(doc.querySelector("[style]")).toBeNull();
    const headers = doc.querySelectorAll("th");
    expect(headers[0]?.getAttribute("class")).toBe("align-left");
    expect(headers[1]?.getAttribute("class")).toBe("align-right");
    expect(doc.querySelectorAll("td")[1]?.getAttribute("class")).toBe("align-right");
  });

  it("bloque_de_codigo_sin_cerrar_mientras_llega", () => {
    expect(() => parse("```py\nprint(")).not.toThrow();
    expect(parse("```py\nprint(").querySelector("pre > code")).not.toBeNull();
  });

  it("entrada_vacia", () => {
    expect(renderMarkdown("")).toBe("");
  });
});
