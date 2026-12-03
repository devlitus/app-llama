import { describe, expect, it } from "vitest";
import { summaryFixture } from "./test-support";
import { cardSpecs, deleteLabel, revealLabel, statusTone } from "./view-model";

describe("cardSpecs", () => {
  it("specs_arquitectura_y_parametros", () => {
    expect(cardSpecs(summaryFixture())).toBe("llama · 7,2 B");
  });

  it("specs_con_size_label", () => {
    expect(cardSpecs(summaryFixture({ parameter_count: 0, size_label: "7B" }))).toBe("llama · 7B");
  });

  it("specs_sin_arquitectura", () => {
    expect(cardSpecs(summaryFixture({ architecture: null }))).toBe("7,2 B");
  });

  it("specs_sin_parametros", () => {
    expect(cardSpecs(summaryFixture({ parameter_count: 0, size_label: null }))).toBe("llama");
  });

  it("specs_vacias", () => {
    const empty = summaryFixture({ architecture: null, parameter_count: 0, size_label: null });
    expect([cardSpecs(empty), cardSpecs(null)]).toEqual(["", ""]);
  });
});

describe("statusTone", () => {
  it("tono_por_estado", () => {
    expect([
      statusTone("Ready"),
      statusTone("Missing"),
      statusTone({ Invalid: { reason: "x" } }),
      statusTone({ Incomplete: { missing: [2] } }),
    ]).toEqual([null, "danger", "danger", "warning"]);
  });
});

describe("etiquetas de acción", () => {
  it("etiquetas_de_accion", () => {
    expect(revealLabel("mistral-7b-Q4_K_M")).toBe("Abrir carpeta de mistral-7b-Q4_K_M");
    expect(deleteLabel("mistral-7b-Q4_K_M")).toBe("Borrar mistral-7b-Q4_K_M");
  });
});
