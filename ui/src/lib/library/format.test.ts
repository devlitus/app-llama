import { describe, expect, it } from "vitest";
import { formatParams, parametersLabel, statusLabel } from "./format";
import type { GgufSummary } from "./types";

function summary(overrides: Partial<GgufSummary>): GgufSummary {
  return {
    version: 3,
    architecture: "llama",
    name: null,
    context_length: null,
    block_count: null,
    parameter_count: 0,
    size_label: null,
    quantization: null,
    chat_template: null,
    split: null,
    tensor_count: 0,
    ...overrides,
  };
}

describe("formato de la biblioteca", () => {
  it("format_params_unidades", () => {
    expect([0, 999, 494_032_768, 7_241_732_096, 70_553_706_496].map(formatParams)).toEqual([
      "—",
      "999",
      "494 M",
      "7,2 B",
      "70,6 B",
    ]);
  });

  it("parametros_cuenta_si_los_hay", () => {
    expect(parametersLabel(summary({ parameter_count: 7_241_732_096, size_label: "7B" }))).toBe(
      "7,2 B",
    );
  });

  it("parametros_cero_usa_size_label", () => {
    expect(parametersLabel(summary({ size_label: "7B" }))).toBe("7B");
  });

  it("parametros_cero_sin_size_label_ni_resumen", () => {
    expect([parametersLabel(summary({})), parametersLabel(null)]).toEqual(["—", "—"]);
  });

  it("estado_listo_y_perdido", () => {
    expect([statusLabel("Ready"), statusLabel("Missing")]).toEqual([
      "Listo",
      "El fichero ya no existe",
    ]);
  });

  it("estado_invalido_muestra_el_motivo", () => {
    expect(statusLabel({ Invalid: { reason: "fichero truncado" } })).toBe(
      "No válido: fichero truncado",
    );
  });

  it("estado_incompleto_nombra_los_shards", () => {
    expect(
      [[2], [2, 3], [2, 3, 5]].map((missing) => statusLabel({ Incomplete: { missing } })),
    ).toEqual([
      "Incompleto: falta el shard 2",
      "Incompleto: faltan los shards 2 y 3",
      "Incompleto: faltan los shards 2, 3 y 5",
    ]);
  });
});
