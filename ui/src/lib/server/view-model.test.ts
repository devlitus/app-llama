import { describe, expect, it } from "vitest";
import {
  appendLog,
  applyProviderValues,
  differsFromProvider,
  droppedLabel,
  emptyLogLabel,
  endpointUrl,
  isAccessDenied,
  LOG_CAPACITY,
  logTone,
  mergeLogs,
  providerNote,
  providerValuesLabel,
  serverFailureOf,
  shouldAdoptRefreshed,
  statusView,
  suggestedPortFor,
  tokenAccess,
  validateProfile,
  visibleLines,
} from "./view-model";
import type { ServerFailure, TokenAccess } from "./view-model";
import type { TokenStatus } from "../hf/types";
import { defaultProfile, profileView, providerSampling, providerView } from "./test-support";
import type { LogLine, LogStream, ModelProfile, ProviderStatus, ServerState } from "./types";

function line(seq: number, stream: LogStream = "Stdout"): LogLine {
  return { seq, stream, text: `línea ${seq}` };
}

const seqs = (lines: readonly LogLine[]) => lines.map((entry) => entry.seq);

describe("búfer de logs", () => {
  it("log_acotado", () => {
    let buffer = mergeLogs({ lines: [], dropped: 0 }, []);
    for (let seq = 0; seq < 2500; seq += 1) {
      buffer = appendLog(buffer.lines, buffer.dropped, line(seq), LOG_CAPACITY);
    }

    expect(LOG_CAPACITY).toBe(2000);
    expect(buffer.lines).toHaveLength(2000);
    expect(buffer.dropped).toBe(500);
    expect(buffer.lines[0].seq).toBe(500);
    expect(buffer.lines[1999].seq).toBe(2499);
  });

  it("log_ignora_seq_duplicados", () => {
    const hydrated = mergeLogs({ lines: Array.from({ length: 10 }, (_, i) => line(i)), dropped: 0 }, []);

    const middle = appendLog(hydrated.lines, hydrated.dropped, line(5), LOG_CAPACITY);
    const last = appendLog(hydrated.lines, hydrated.dropped, line(9), LOG_CAPACITY);

    expect(middle.lines).toHaveLength(10);
    expect(last.lines).toHaveLength(10);
    expect(last.dropped).toBe(0);
  });

  it("log_anade_el_siguiente_seq", () => {
    const hydrated = mergeLogs({ lines: [line(0), line(1)], dropped: 3 }, []);

    const result = appendLog(hydrated.lines, hydrated.dropped, line(2), LOG_CAPACITY);

    expect(seqs(result.lines)).toEqual([0, 1, 2]);
    expect(result.dropped).toBe(3);
  });

  it("log_acepta_la_primera_linea_aunque_el_seq_no_sea_cero", () => {
    const result = appendLog([], 0, line(7), LOG_CAPACITY);

    expect(seqs(result.lines)).toEqual([7]);
  });

  it("log_no_muta_la_entrada", () => {
    const lines = [line(0)];

    appendLog(lines, 0, line(1), LOG_CAPACITY);

    expect(seqs(lines)).toEqual([0]);
  });

  it("log_hydrate_acota_a_la_capacidad", () => {
    const lines = Array.from({ length: 2003 }, (_, i) => line(i));

    const buffer = mergeLogs({ lines, dropped: 10 }, []);

    expect(buffer.lines).toHaveLength(2000);
    expect(buffer.lines[0].seq).toBe(3);
    expect(buffer.dropped).toBe(13);
  });
});

describe("fusión de snapshot y eventos", () => {
  it("merge_conserva_lineas_recibidas_posteriores_al_snapshot", () => {
    const snapshot = { lines: [line(0), line(1)], dropped: 2 };

    const merged = mergeLogs(snapshot, [line(2), line(3)]);

    expect(seqs(merged.lines)).toEqual([0, 1, 2, 3]);
    expect(merged.dropped).toBe(2);
  });

  it("merge_no_duplica_lineas_solapadas", () => {
    const merged = mergeLogs({ lines: [line(0), line(1)], dropped: 0 }, [line(1), line(2)]);

    expect(seqs(merged.lines)).toEqual([0, 1, 2]);
  });

  it("merge_con_snapshot_vacio_conserva_las_recibidas", () => {
    const merged = mergeLogs({ lines: [], dropped: 5 }, [line(7), line(8)]);

    expect(seqs(merged.lines)).toEqual([7, 8]);
    expect(merged.dropped).toBe(5);
  });

  it("merge_acota_a_la_capacidad_sumando_el_exceso_a_dropped", () => {
    const lines = Array.from({ length: 1999 }, (_, i) => line(i));

    const merged = mergeLogs({ lines, dropped: 1 }, [line(1999), line(2000), line(2001)]);

    expect(merged.lines).toHaveLength(2000);
    expect(merged.lines[0].seq).toBe(2);
    expect(merged.lines[1999].seq).toBe(2001);
    expect(merged.dropped).toBe(3);
  });
});

describe("statusView", () => {
  it("status_detenido", () => {
    expect(statusView("Stopped")).toEqual({
      label: "Detenido",
      tone: "neutral",
      canStart: true,
      canStop: false,
      port: null,
    });
  });

  it("status_cargando", () => {
    expect(statusView({ Starting: { port: 8080 } })).toEqual({
      label: "Cargando",
      tone: "busy",
      canStart: false,
      canStop: true,
      port: null,
    });
  });

  it("status_listo_con_puerto", () => {
    expect(statusView({ Ready: { port: 8080 } })).toEqual({
      label: "Listo",
      tone: "success",
      canStart: false,
      canStop: true,
      port: 8080,
    });
    expect(endpointUrl(8080)).toBe("http://127.0.0.1:8080/v1");
  });

  it("status_error_permite_reiniciar", () => {
    const state: ServerState = {
      Error: { kind: "Exited", message: "El servidor terminó", suggested_port: null },
    };

    expect(statusView(state)).toEqual({
      label: "Error",
      tone: "error",
      canStart: true,
      canStop: false,
      port: null,
    });
  });

  it("status_parando", () => {
    expect(statusView("Stopping")).toEqual({
      label: "Parando",
      tone: "busy",
      canStart: false,
      canStop: false,
      port: null,
    });
  });
});

describe("líneas visibles de la consola", () => {
  it("visibles_todo_devuelve_la_misma_lista", () => {
    const lines = [line(0), line(1, "Stderr")];

    expect(visibleLines(lines, "all")).toBe(lines);
  });

  it("visibles_solo_stderr_en_orden", () => {
    const lines = [line(0), line(1, "Stderr"), line(2), line(3, "Stderr")];

    expect(seqs(visibleLines(lines, "stderr"))).toEqual([1, 3]);
  });

  it("visibles_solo_stderr_sin_coincidencias", () => {
    expect(visibleLines([line(0), line(1)], "stderr")).toEqual([]);
  });

  it("visibles_lista_vacia", () => {
    expect(visibleLines([], "all")).toEqual([]);
    expect(visibleLines([], "stderr")).toEqual([]);
  });

  it("visibles_no_muta_la_entrada", () => {
    const lines = Object.freeze([line(0), line(1, "Stderr")]);

    expect(() => visibleLines(lines, "stderr")).not.toThrow();
    expect(lines).toHaveLength(2);
  });

  it("vacio_segun_filtro", () => {
    expect(emptyLogLabel("all")).toBe("Sin registro todavía");
    expect(emptyLogLabel("stderr")).toBe("No hay líneas de stderr");
  });
});

describe("tono de las líneas de log", () => {
  const textLine = (text: string, stream: LogStream): LogLine => ({ seq: 0, stream, text });

  it.each([
    ["0.04.168 I srv server_run: model loaded", "Stderr", "info"],
    ["0.04.168.123 W aviso", "Stderr", "warning"],
    ["1.02.003 E fallo", "Stdout", "error"],
    ["I srv sin marca", "Stderr", "info"],
    ["0.00.001 D depuración", "Stderr", "info"],
  ] as const)("tono_de_log_por_nivel %s", (text, stream, expected) => {
    expect(logTone(textLine(text, stream))).toBe(expected);
  });

  it("tono_de_log_sin_nivel_usa_el_stream", () => {
    expect(logTone(textLine("main: loading model", "Stderr"))).toBe("error");
    expect(logTone(textLine("main: loading model", "Stdout"))).toBe("info");
  });

  it("tono_de_log_no_confunde_palabras", () => {
    expect(logTone(textLine("Iniciando servidor", "Stdout"))).toBe("info");
    expect(logTone(textLine("Error al cargar", "Stdout"))).toBe("info");
  });
});

describe("fallo del servidor", () => {
  const failure = (kind: ServerFailure["kind"], suggested: number | null): ServerFailure => ({
    kind,
    message: "x",
    suggested_port: suggested,
  });

  it("fallo_del_estado", () => {
    expect(serverFailureOf("Stopped")).toBeNull();
    expect(serverFailureOf({ Ready: { port: 8080 } })).toBeNull();
    expect(serverFailureOf({ Error: failure("Exited", null) })).toEqual({
      kind: "Exited",
      message: "x",
      suggested_port: null,
    });
  });

  it("puerto_sugerido_con_perfil", () => {
    expect(suggestedPortFor(failure("PortBusy", 8081), true)).toBe(8081);
  });

  it("puerto_sugerido_sin_perfil", () => {
    expect(suggestedPortFor(failure("PortBusy", 8081), false)).toBeNull();
  });

  it("puerto_sugerido_otro_tipo", () => {
    expect(suggestedPortFor(failure("Exited", 8081), true)).toBeNull();
  });

  it("puerto_sugerido_sin_sugerencia", () => {
    expect(suggestedPortFor(failure("PortBusy", null), true)).toBeNull();
  });

  it("puerto_sugerido_sin_fallo", () => {
    expect(suggestedPortFor(null, true)).toBeNull();
  });

  it("puerto_sugerido_cero_es_valido", () => {
    expect(suggestedPortFor(failure("PortBusy", 0), true)).toBe(0);
  });
});

describe("etiqueta de líneas descartadas", () => {
  it("descartadas_ninguna_no_muestra_nada", () => {
    expect(droppedLabel(0)).toBeNull();
  });

  it("descartadas_singular_y_plural", () => {
    expect(droppedLabel(1)).toBe("1 línea descartada");
    expect(droppedLabel(500)).toBe("500 líneas descartadas");
  });
});

describe("validación local del perfil", () => {
  const INTEGER = "Introduce un número entero";
  const NUMBER = "Introduce un número";
  const withValues = (values: Record<string, unknown>) =>
    defaultProfile(values as Partial<ModelProfile>);

  it("validar_perfil_valido", () => {
    expect(validateProfile(defaultProfile())).toEqual([]);
  });

  it("validar_entero_vacio", () => {
    expect(validateProfile(withValues({ ctx_size: null }))).toEqual([{ field: "ctx_size", reason: INTEGER }]);
  });

  it("validar_entero_con_decimales", () => {
    expect(validateProfile(withValues({ ctx_size: 1.5, batch_size: 512.5, port: 8080.5 }))).toEqual([
      { field: "ctx_size", reason: INTEGER },
      { field: "batch_size", reason: INTEGER },
      { field: "port", reason: INTEGER },
    ]);
  });

  it("validar_capas_y_hilos_exactos", () => {
    expect(validateProfile(withValues({ n_gpu_layers: { Exact: 2.5 }, threads: 1.5 }))).toEqual([
      { field: "n_gpu_layers", reason: INTEGER },
      { field: "threads", reason: INTEGER },
    ]);
  });

  it("validar_capas_auto_y_hilos_auto", () => {
    expect(validateProfile(withValues({ n_gpu_layers: "Auto", threads: null }))).toEqual([]);
  });

  it("validar_decimal_vacio", () => {
    expect(validateProfile(withValues({ temperature: null, top_p: null }))).toEqual([
      { field: "temperature", reason: NUMBER },
      { field: "top_p", reason: NUMBER },
    ]);
  });

  it("valida_campos_nuevos_no_enteros", () => {
    expect(validateProfile(withValues({ top_k: 1.5 }))).toEqual([{ field: "top_k", reason: INTEGER }]);
  });

  it("valida_min_p_y_penalizacion_no_numericos", () => {
    expect(validateProfile(withValues({ min_p: Number.NaN, repeat_penalty: Number.NaN }))).toEqual([
      { field: "min_p", reason: NUMBER },
      { field: "repeat_penalty", reason: NUMBER },
    ]);
  });

  it("valida_muestreo_en_el_orden_del_formulario", () => {
    const draft = withValues({ top_p: null, top_k: null, min_p: null, repeat_penalty: null });

    expect(validateProfile(draft).map((error) => error.field)).toEqual([
      "top_p",
      "top_k",
      "min_p",
      "repeat_penalty",
    ]);
  });
});

describe("valores del proveedor en el borrador", () => {
  const values = providerSampling({ temperature: 0.7, top_k: 20 });

  it("aplicar_solo_campos_presentes", () => {
    const draft = defaultProfile({ port: 9000 });

    expect(applyProviderValues(draft, values)).toEqual(
      defaultProfile({ port: 9000, temperature: 0.7, top_k: 20 }),
    );
  });

  it("aplicar_no_muta_el_borrador", () => {
    const draft = defaultProfile({ port: 9000 });

    applyProviderValues(draft, values);

    expect(draft).toEqual(defaultProfile({ port: 9000 }));
  });

  it("aplicar_cero_no_se_confunde_con_ausente", () => {
    expect(applyProviderValues(defaultProfile(), providerSampling({ min_p: 0 })).min_p).toBe(0);
  });

  it("difiere_del_proveedor", () => {
    expect(differsFromProvider(defaultProfile({ temperature: 0.7, top_k: 20 }), values)).toBe(false);
    expect(differsFromProvider(defaultProfile({ temperature: 0.7 }), values)).toBe(true);
    expect(differsFromProvider(defaultProfile(), providerSampling())).toBe(false);
  });
});

describe("nota del proveedor", () => {
  const values = providerSampling({ temperature: 0.6, top_p: 0.95, top_k: 20 });
  const LABEL = "temperatura 0,6 · top-p 0,95 · top-k 20";
  const cases: [ProviderStatus, string, "apply" | "open" | null][] = [
    ["gguf", `Recomendados por el proveedor (metadatos del GGUF): ${LABEL}`, "apply"],
    ["hugging_face", `Recomendados por el proveedor (Hugging Face · o/r): ${LABEL}`, "apply"],
    ["pending", "Buscando los valores del proveedor…", null],
    ["none", "El proveedor no publica ajustes recomendados: se usan los de la app", "open"],
    ["unavailable", "Modelo sin proveedor conocido: se usan los valores de la app", null],
  ];

  it.each(cases)("nota_por_estado %s", (status, text, action) => {
    const provider = providerView({ status, repo: "o/r", values });

    expect(providerNote(provider, false, "unknown")).toEqual({ text, action });
  });

  it("nota_por_estado error_de_red", () => {
    expect(providerNote(providerView({ status: "pending" }), true, "unknown")).toEqual({
      text: "No se pudieron consultar los valores del proveedor",
      action: "retry",
    });
  });

  const NO_ACCESS = "Sin acceso al repositorio del proveedor: se usan los valores de la app";
  const restrictedCases: [TokenAccess, string][] = [
    ["unknown", NO_ACCESS],
    ["missing", `${NO_ACCESS}. Falta el token de Hugging Face en Ajustes`],
    [
      "invalid",
      `${NO_ACCESS}. Hugging Face no reconoce el token guardado: cámbialo en Ajustes`,
    ],
    [
      "present",
      `${NO_ACCESS}. El token guardado no da acceso: puede que tengas que aceptar las condiciones en la página del modelo o en la de su modelo base`,
    ],
  ];

  it.each(restrictedCases)("nota_restringida_segun_token %s", (token, text) => {
    const provider = providerView({ status: "restricted", repo: "o/r" });

    expect(providerNote(provider, false, token)).toEqual({ text, action: "open" });
  });

  it.each<[TokenStatus, TokenAccess]>([
    [{ present: false, user: null, invalid: false }, "missing"],
    [{ present: true, user: null, invalid: true }, "invalid"],
    [{ present: true, user: "ana", invalid: false }, "present"],
    [{ present: true, user: null, invalid: false }, "present"],
  ])("acceso_del_token %o", (status, access) => {
    expect(tokenAccess(status)).toBe(access);
  });

  it.each<[string, unknown, boolean]>([
    ["Unauthorized", { code: "Unauthorized", message: "x" }, true],
    ["Forbidden", { code: "Forbidden", message: "x" }, true],
    ["Network", { code: "Network", message: "x" }, false],
    ["RateLimited", { code: "RateLimited", message: "x" }, false],
    ["Error", new Error("x"), false],
  ])("acceso_denegado_por_codigo %s", (_name, failure, denied) => {
    expect(isAccessDenied(failure)).toBe(denied);
  });

  it("etiqueta_de_valores", () => {
    const published = providerSampling({ temperature: 0.6, top_p: 0.95, top_k: 20, repeat_penalty: 1.05 });

    expect(providerValuesLabel(published)).toBe(
      "temperatura 0,6 · top-p 0,95 · top-k 20 · penalización 1,05",
    );
  });

  it("etiqueta_de_valores_muestra_el_cero", () => {
    expect(providerValuesLabel(providerSampling({ min_p: 0 }))).toBe("min-p 0");
  });
});

describe("adopción de la vista refrescada", () => {
  const profile = () => defaultProfile({ n_gpu_layers: { Exact: 4 } });
  const loaded = (saved: boolean) => profileView({ saved, profile: profile() });
  const refreshed = profileView({ profile: defaultProfile({ temperature: 0.7 }) });

  it("adoptar_si_intacto_y_sin_guardar", () => {
    expect(shouldAdoptRefreshed(loaded(false), profile(), refreshed)).toBe(true);
  });

  it("no_adoptar_si_editado", () => {
    expect(shouldAdoptRefreshed(loaded(false), { ...profile(), port: 9000 }, refreshed)).toBe(false);
  });

  it("no_adoptar_si_editado_un_campo_anidado", () => {
    const draft = { ...profile(), n_gpu_layers: { Exact: 5 } };

    expect(shouldAdoptRefreshed(loaded(false), draft, refreshed)).toBe(false);
  });

  it("no_adoptar_si_guardado", () => {
    expect(shouldAdoptRefreshed(loaded(true), profile(), refreshed)).toBe(false);
  });

  it("no_adoptar_si_la_vista_refrescada_esta_guardada", () => {
    expect(shouldAdoptRefreshed(loaded(false), profile(), { ...refreshed, saved: true })).toBe(false);
  });
});
