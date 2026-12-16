import { describe, expect, it } from "vitest";
import {
  blockStatusMessage,
  chatTemplateLabel,
  formatSetting,
  pipelineLabel,
  sourceLabel,
} from "./sheet-format";

describe("formatSetting", () => {
  it("format_setting", () => {
    expect([0.95, 1, 1.05, 0.8].map(formatSetting)).toEqual(["0,95", "1", "1,05", "0,8"]);
  });

  it("format_setting_limita_a_dos_decimales", () => {
    expect(formatSetting(0.123456)).toBe("0,12");
  });
});

describe("pipelineLabel", () => {
  it("pipeline_label", () => {
    expect(["text-generation", "image-text-to-text", "foo", null].map(pipelineLabel)).toEqual([
      "Generación de texto",
      "Imagen y texto a texto",
      "foo",
      null,
    ]);
  });
});

describe("sourceLabel", () => {
  it("source_label", () => {
    expect(sourceLabel("base")).toBe("Modelo base");
    expect(sourceLabel("gguf")).toBe("Repositorio GGUF");
  });
});

describe("blockStatusMessage", () => {
  it("block_status_ok_no_avisa", () => {
    expect(blockStatusMessage("training", "ok")).toBeNull();
  });

  it("block_status_faltante_por_bloque", () => {
    expect(blockStatusMessage("training", "missing")).toBe(
      "El proveedor no publica una descripción en su ficha",
    );
    expect(blockStatusMessage("settings", "missing")).toBe(
      "El proveedor no publica ajustes de generación",
    );
    expect(blockStatusMessage("provider", "missing")).toBe("Sin datos del proveedor");
  });

  it("block_status_restringido", () => {
    for (const block of ["training", "settings", "provider"] as const) {
      const message = blockStatusMessage(block, "restricted");
      expect(message).toContain("restringido");
      expect(message).toContain("Ajustes");
    }
  });
});

describe("chatTemplateLabel", () => {
  it("chat_template_label", () => {
    expect(chatTemplateLabel(true)).toBe("Incluida en el GGUF");
    expect(chatTemplateLabel(false)).toBe("No incluida: se usará chatml al ejecutar");
  });
});
