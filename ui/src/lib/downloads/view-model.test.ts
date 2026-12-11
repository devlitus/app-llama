import { describe, expect, it } from "vitest";
import type { UnitView } from "./store.svelte";
import type { UnitState } from "./types";
import {
  finishedDetail,
  focusEyebrow,
  focusSubtitle,
  isFailed,
  isFinished,
  isVerifying,
  mainProgress,
  partitionUnits,
  phaseSteps,
  progressPercent,
  queueProgress,
  queueStatus,
  rateDetail,
  upcomingHeading,
} from "./view-model";

function unit(id: number, state: UnitState, overrides: Partial<UnitView> = {}): UnitView {
  return {
    id,
    version: 1,
    repo_id: "ana/modelo-GGUF",
    revision: "9217aaaa",
    display_name: `modelo-${id}`,
    state,
    total_bytes: 4_831_838_208,
    files: [],
    ...overrides,
  };
}

const ids = (units: readonly UnitView[]): number[] => units.map((u) => u.id);

describe("partitionUnits", () => {
  it("particion_vacia", () => {
    expect(partitionUnits([])).toEqual({ failed: [], focus: null, upcoming: [], finished: [] });
  });

  it("foco_es_la_primera_descargando", () => {
    const p = partitionUnits([unit(1, "Queued"), unit(2, "Downloading"), unit(3, "Downloading")]);
    expect(p.focus?.id).toBe(2);
    expect(ids(p.upcoming)).toEqual([3, 1]);
  });

  it("foco_verificando_sin_descargando", () => {
    const p = partitionUnits([unit(1, "Paused"), unit(2, "Verifying")]);
    expect(p.focus?.id).toBe(2);
    expect(ids(p.upcoming)).toEqual([1]);
  });

  it("descargando_tiene_prioridad_sobre_verificando", () => {
    const p = partitionUnits([unit(1, "Verifying"), unit(2, "Downloading")]);
    expect(p.focus?.id).toBe(2);
    expect(ids(p.upcoming)).toEqual([1]);
  });

  it("sin_ejecucion_no_hay_foco", () => {
    const p = partitionUnits([unit(1, "Paused"), unit(2, "Queued")]);
    expect(p.focus).toBeNull();
    expect(ids(p.upcoming)).toEqual([2, 1]);
  });

  it("orden_de_la_cola", () => {
    const p = partitionUnits([
      unit(1, "Paused"),
      unit(2, "Queued"),
      unit(3, "Verifying"),
      unit(4, "Queued"),
      unit(5, "Downloading"),
    ]);
    expect(p.focus?.id).toBe(5);
    expect(ids(p.upcoming)).toEqual([3, 2, 4, 1]);
  });

  it("fallidas_y_terminadas_en_orden_del_store", () => {
    const p = partitionUnits([
      unit(1, "Completed"),
      unit(2, { Failed: "Network" }),
      unit(3, "Cancelled"),
      unit(4, { Failed: { Io: { message: "x" } } }),
    ]);
    expect(ids(p.failed)).toEqual([2, 4]);
    expect(ids(p.finished)).toEqual([1, 3]);
    expect(p.focus).toBeNull();
    expect(p.upcoming).toEqual([]);
  });

  it("particion_total_sin_duplicados", () => {
    const p = partitionUnits([
      unit(1, "Queued"),
      unit(2, "Downloading"),
      unit(3, "Verifying"),
      unit(4, "Paused"),
      unit(5, "Completed"),
      unit(6, "Cancelled"),
      unit(7, { Failed: "Network" }),
    ]);
    const all = [...p.failed, ...(p.focus ? [p.focus] : []), ...p.upcoming, ...p.finished];
    expect(ids(all).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(all).toHaveLength(7);
  });

  it("particion_no_muta_la_entrada", () => {
    const input = Object.freeze([unit(1, "Paused"), unit(2, "Downloading"), unit(3, "Queued")]);
    expect(() => partitionUnits(input)).not.toThrow();
    expect(ids(input)).toEqual([1, 2, 3]);
  });
});

describe("predicados de estado", () => {
  it("is_verifying_por_estado_o_fase", () => {
    const verifyPhase = {
      phase: "Verify" as const,
      verify: { downloaded_bytes: 0, total_bytes: 1, bytes_per_sec: 0, eta_secs: null },
    };
    expect(isVerifying(unit(1, "Verifying"))).toBe(true);
    expect(isVerifying(unit(1, "Downloading", { progress: verifyPhase }))).toBe(true);
    expect(isVerifying(unit(1, "Downloading", { progress: { phase: "Download" } }))).toBe(false);
  });

  it("is_failed_e_is_finished", () => {
    expect(isFailed({ Failed: "Network" })).toBe(true);
    expect(isFailed("Paused")).toBe(false);
    expect(isFinished("Completed")).toBe(true);
    expect(isFinished("Cancelled")).toBe(true);
    expect(isFinished("Queued")).toBe(false);
  });
});

const TOTAL = 4_831_838_208;
const GIB = 1_073_741_824;

const downloadEvent = {
  downloaded_bytes: 1_288_490_189,
  total_bytes: TOTAL,
  bytes_per_sec: 12_897_485,
  eta_secs: 200,
};

const verifyEvent = {
  downloaded_bytes: 0,
  total_bytes: TOTAL,
  bytes_per_sec: 1_610_612_736,
  eta_secs: 3,
};

const downloadingPhases = [
  { id: "download", label: "1 · Descarga", status: "current", detail: "12,3 MiB/s · quedan 3 min 20 s" },
  { id: "verify", label: "2 · Verificación SHA256", status: "pending", detail: "Pendiente" },
  { id: "library", label: "3 · En Biblioteca", status: "pending", detail: "Pendiente" },
];

describe("mainProgress", () => {
  it("main_progress_con_evento", () => {
    const u = unit(1, "Downloading", { progress: { phase: "Download", download: downloadEvent } });
    expect(mainProgress(u)).toEqual({ value: 1_288_490_189, max: TOTAL });
  });

  it("main_progress_sin_evento_usa_snapshot", () => {
    const u = unit(1, "Paused", {
      files: [
        { relative_path: "a.gguf", size: GIB, status: "Verified" },
        { relative_path: "b.gguf", size: TOTAL - GIB, status: "Pending" },
      ],
    });
    expect(mainProgress(u)).toEqual({ value: GIB, max: TOTAL });
  });

  it("bytes_en_disco_por_inclusion", () => {
    const u = unit(1, "Paused", {
      files: [
        { relative_path: "a.gguf", size: 10, status: "Verified" },
        { relative_path: "b.gguf", size: 20, status: "Preexisting" },
        { relative_path: "c.gguf", size: 40, status: "Pending" },
      ],
    });
    expect(mainProgress(u).value).toBe(30);
  });

  it("main_progress_completada_llena", () => {
    const u = unit(1, "Completed", {
      files: [
        { relative_path: "a.gguf", size: TOTAL / 2, status: "Verified" },
        { relative_path: "b.gguf", size: TOTAL / 2, status: "Preexisting" },
      ],
    });
    expect(mainProgress(u)).toEqual({ value: TOTAL, max: TOTAL });
  });
});

describe("progressPercent", () => {
  it("percent_trunca", () => {
    expect(progressPercent(1_288_490_189, TOTAL)).toBe(26);
    expect(progressPercent(199, 200)).toBe(99);
  });

  it("percent_limites", () => {
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(5, 0)).toBe(0);
    expect(progressPercent(0, 10)).toBe(0);
    expect(progressPercent(10, 10)).toBe(100);
    expect(progressPercent(15, 10)).toBe(100);
  });
});

describe("rateDetail", () => {
  it("rate_detail_con_eta", () => {
    expect(rateDetail({ bytes_per_sec: 12_897_485, eta_secs: 200 })).toBe(
      "12,3 MiB/s · quedan 3 min 20 s",
    );
  });

  it("rate_detail_sin_eta", () => {
    expect(rateDetail({ bytes_per_sec: 12_897_485, eta_secs: null })).toBe("12,3 MiB/s");
  });
});

describe("phaseSteps", () => {
  it("fases_descargando", () => {
    const u = unit(1, "Downloading", { progress: { phase: "Download", download: downloadEvent } });
    expect(phaseSteps(u)).toEqual(downloadingPhases);
  });

  it("fases_descargando_sin_evento", () => {
    const steps = phaseSteps(unit(1, "Downloading"));
    expect(steps[0]).toEqual({
      id: "download",
      label: "1 · Descarga",
      status: "current",
      detail: "En curso",
    });
  });

  it("fases_verificando_con_evento", () => {
    const u = unit(1, "Downloading", {
      progress: { phase: "Verify", download: downloadEvent, verify: verifyEvent },
    });
    expect(phaseSteps(u)).toEqual([
      { id: "download", label: "1 · Descarga", status: "done", detail: "Completada" },
      {
        id: "verify",
        label: "2 · Verificación SHA256",
        status: "current",
        detail: "0 % · 1,5 GiB/s · quedan 3 s",
      },
      { id: "library", label: "3 · En Biblioteca", status: "pending", detail: "Pendiente" },
    ]);
  });

  it("fases_verificando_sin_evento", () => {
    const steps = phaseSteps(unit(1, "Verifying"));
    expect(steps[0]).toMatchObject({ id: "download", status: "done" });
    expect(steps[1]).toMatchObject({ id: "verify", status: "current", detail: "En curso" });
  });
});

describe("textos del foco", () => {
  it("eyebrow_por_fase", () => {
    expect(focusEyebrow(unit(1, "Downloading", { progress: { phase: "Download" } }))).toBe(
      "Descargando ahora",
    );
    expect(focusEyebrow(unit(1, "Verifying"))).toBe("Verificando ahora");
  });

  it("subtitulo_un_fichero", () => {
    const u = unit(1, "Downloading", {
      repo_id: "ana/m-GGUF",
      files: [{ relative_path: "m-Q4_K_M.gguf", size: 1, status: "Pending" }],
    });
    expect(focusSubtitle(u)).toBe("ana/m-GGUF · m-Q4_K_M.gguf");
  });

  it("subtitulo_varias_partes", () => {
    const files = ["m-00001-of-00003.gguf", "m-00002-of-00003.gguf", "m-00003-of-00003.gguf"].map(
      (relative_path) => ({ relative_path, size: 1, status: "Pending" as const }),
    );
    expect(focusSubtitle(unit(1, "Downloading", { repo_id: "ana/m-GGUF", files }))).toBe(
      "ana/m-GGUF · m-00001-of-00003.gguf · 3 partes",
    );
  });

  it("subtitulo_sin_ficheros", () => {
    expect(focusSubtitle(unit(1, "Downloading", { repo_id: "ana/m-GGUF", files: [] }))).toBe(
      "ana/m-GGUF",
    );
  });
});

const verifying580 = {
  phase: "Verify" as const,
  verify: { downloaded_bytes: 580, total_bytes: 1000, bytes_per_sec: 1, eta_secs: 1 },
};
const downloading250 = {
  phase: "Download" as const,
  download: { downloaded_bytes: 250, total_bytes: 1000, bytes_per_sec: 1, eta_secs: 1 },
};
const pausedWithGib = () =>
  unit(1, "Paused", { files: [{ relative_path: "a.gguf", size: GIB, status: "Verified" }] });

describe("estado de la cola", () => {
  it("estado_cola_verificando_con_evento", () => {
    expect(queueStatus(unit(1, "Verifying", { progress: verifying580 }))).toEqual({
      text: "Verificando · 58 %",
      tone: "success",
    });
  });

  it("estado_cola_verificando_sin_evento", () => {
    expect(queueStatus(unit(1, "Verifying"))).toEqual({ text: "Verificando", tone: "success" });
  });

  it("estado_cola_descargando", () => {
    expect(queueStatus(unit(1, "Downloading", { progress: downloading250 }))).toEqual({
      text: "Descargando · 25 %",
      tone: "accent",
    });
  });

  it("estado_cola_en_pausa", () => {
    expect(queueStatus(pausedWithGib())).toEqual({
      text: "En pausa · 1,0 GiB de 4,5 GiB",
      tone: "warning",
    });
  });

  it("estado_cola_en_cola", () => {
    expect(queueStatus(unit(1, "Queued"))).toEqual({ text: "En cola · 4,5 GiB", tone: "muted" });
  });
});

describe("barra de la cola", () => {
  it("barra_cola_verificando", () => {
    expect(queueProgress(unit(1, "Verifying", { progress: verifying580 }))).toEqual({
      value: 580,
      max: 1000,
      label: "Verificación",
      tone: "success",
    });
  });

  it("barra_cola_sin_barra", () => {
    expect(queueProgress(unit(1, "Queued"))).toBeNull();
    expect(queueProgress(unit(1, "Verifying"))).toBeNull();
  });

  it("barra_cola_pausa_y_descarga", () => {
    expect(queueProgress(pausedWithGib())).toEqual({
      value: GIB,
      max: TOTAL,
      label: "Descarga",
      tone: "muted",
    });
    expect(queueProgress(unit(1, "Downloading", { progress: downloading250 }))).toEqual({
      value: 250,
      max: 1000,
      label: "Descarga",
      tone: "accent",
    });
  });
});

describe("textos de la lista", () => {
  it("titulo_a_continuacion", () => {
    expect(upcomingHeading(0)).toBe("A continuación · 0");
    expect(upcomingHeading(3)).toBe("A continuación · 3");
  });

  it("detalle_terminada", () => {
    expect(finishedDetail(unit(1, "Completed"))).toBe("4,5 GiB · completada");
    expect(finishedDetail(unit(2, "Cancelled"))).toBe("Cancelada");
  });
});
