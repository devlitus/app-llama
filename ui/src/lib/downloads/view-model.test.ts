import { describe, expect, it } from "vitest";
import type { UnitView } from "./store.svelte";
import type { UnitState } from "./types";
import { isFailed, isFinished, isVerifying, partitionUnits } from "./view-model";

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
