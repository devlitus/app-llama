import { describe, expect, it } from "vitest";
import { deleteConfirmation, fileNameOf, formatParams, parametersLabel, statusLabel } from "./format";
import type { GgufSummary, LibraryEntry } from "./types";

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
  it("format_params_umbral_de_millardo", () => {
    expect([999_500_000, 999_499_999].map(formatParams)).toEqual(["1,0 B", "999 M"]);
  });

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

function entry(overrides: Partial<LibraryEntry>): LibraryEntry {
  return {
    id: "C:\\models\\m-00001-of-00003.gguf",
    display_name: "m",
    origin: "Local",
    files: ["a", "b", "c"],
    total_bytes: 4_402_341_478,
    shards: 3,
    summary: null,
    status: "Ready",
    ...overrides,
  };
}

describe("deleteConfirmation", () => {
  it("modelo_local_indica_ficheros_y_tamano", () => {
    expect(deleteConfirmation(entry({}))).toBe(
      "¿Borrar «m» del disco? Se borrarán 3 ficheros (4,1 GiB).",
    );
  });

  it("modelo_local_de_un_fichero_va_en_singular", () => {
    expect(deleteConfirmation(entry({ files: ["a"], total_bytes: 2048 }))).toBe(
      "¿Borrar «m» del disco? Se borrará 1 fichero (2,0 KiB).",
    );
  });

  it("modelo_referenciado_aclara_que_no_borra_el_fichero", () => {
    expect(deleteConfirmation(entry({ origin: "Referenced", files: ["a"] }))).toBe(
      "¿Quitar «m» de la biblioteca? Solo se quitará de la lista: no se borrará el fichero de su ubicación (1 fichero, 4,1 GiB).",
    );
  });
});

describe("fileNameOf", () => {
  it("toma_el_ultimo_segmento_con_ambos_separadores", () => {
    expect(fileNameOf("C:\\models\\m.gguf")).toBe("m.gguf");
    expect(fileNameOf("/home/ana/m.gguf")).toBe("m.gguf");
    expect(fileNameOf("m.gguf")).toBe("m.gguf");
  });
});
