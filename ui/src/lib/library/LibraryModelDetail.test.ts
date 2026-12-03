import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import LibraryModelDetail from "./LibraryModelDetail.svelte";
import { entryFixture, summaryFixture } from "./test-support";
import type { LibraryEntry } from "./types";

afterEach(cleanup);

function renderDetail(overrides: Partial<LibraryEntry> = {}, headingId = "titulo-x") {
  return render(LibraryModelDetail, { entry: entryFixture(overrides), headingId });
}

function pairs(container: HTMLElement): [string, string][] {
  return [...container.querySelectorAll("dt")].map((dt) => [
    dt.textContent?.trim() ?? "",
    dt.nextElementSibling?.textContent?.trim() ?? "",
  ]);
}

describe("LibraryModelDetail", () => {
  it("detalle_campos_completos", () => {
    const { container } = renderDetail();
    expect(pairs(container)).toEqual([
      ["Nombre del modelo", "Mistral 7B Instruct"],
      ["Estado", "Listo"],
      ["Origen", "En el directorio de modelos"],
      ["Arquitectura", "llama"],
      ["Parámetros", "7,2 B"],
      ["Cuantización", "Q4_K_M"],
      ["Contexto", "4096"],
      ["Capas", "32"],
      ["Tensores", "291"],
      ["Versión de GGUF", "3"],
      ["Tamaño total", "4,1 GiB"],
      ["Shards", "3"],
      ["Ficheros", "C:\\models\\mistral-7b-Q4_K_M.gguf"],
    ]);
  });

  it("detalle_sin_resumen", () => {
    const { container } = renderDetail({ summary: null });
    const empty = new Set([
      "Nombre del modelo",
      "Arquitectura",
      "Parámetros",
      "Cuantización",
      "Contexto",
      "Capas",
      "Tensores",
      "Versión de GGUF",
    ]);
    const dashed = pairs(container).filter(([, value]) => value === "—");
    expect(dashed.map(([label]) => label)).toEqual([...empty]);
    expect(screen.getByText("Sin plantilla de chat")).toBeInstanceOf(HTMLElement);
  });

  it("detalle_estado_y_origen", () => {
    const { container } = renderDetail({
      status: { Invalid: { reason: "fichero truncado" } },
      origin: "Referenced",
    });
    const found = Object.fromEntries(pairs(container));
    expect(found["Estado"]).toBe("No válido: fichero truncado");
    expect(found["Origen"]).toBe("Referenciado (fichero fuera del directorio de modelos)");
  });

  it("detalle_titulo_con_id", () => {
    renderDetail({}, "titulo-x");
    const title = screen.getByRole("heading", { level: 2 });
    expect(title.id).toBe("titulo-x");
    expect(title.textContent).toBe("mistral-7b-Q4_K_M");
  });

  it("detalle_plantilla_en_details", () => {
    const template = summaryFixture().chat_template as string;
    const { container } = renderDetail();
    const pre = screen.getByText(template);
    expect(pre.tagName).toBe("PRE");
    const details = pre.closest("details");
    expect(details?.querySelector("summary")?.textContent).toBe("Plantilla de chat");
    expect(container.querySelectorAll("details")).toHaveLength(1);
  });

  it("detalle_sin_style", () => {
    const { container } = renderDetail();
    expect(container.querySelector("[style]")).toBeNull();
  });
});
