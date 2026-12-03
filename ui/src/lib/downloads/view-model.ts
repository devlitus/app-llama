import type { UnitView } from "./store.svelte";
import type { FailureKind, UnitState } from "./types";

export interface PartitionedUnits {
  failed: UnitView[];
  focus: UnitView | null;
  upcoming: UnitView[];
  finished: UnitView[];
}

export function isFailed(state: UnitState): state is { Failed: FailureKind } {
  return typeof state === "object";
}

export function isFinished(state: UnitState): boolean {
  return state === "Completed" || state === "Cancelled";
}

export function isVerifying(unit: UnitView): boolean {
  return unit.state === "Verifying" || unit.progress?.phase === "Verify";
}

// Menor rango = antes en "A continuación": en ejecución, cola (FIFO) y pausa.
function upcomingRank(state: UnitState): number {
  if (state === "Downloading" || state === "Verifying") return 0;
  return state === "Queued" ? 1 : 2;
}

function pickFocus(active: readonly UnitView[]): UnitView | null {
  return (
    active.find((unit) => unit.state === "Downloading") ??
    active.find((unit) => unit.state === "Verifying") ??
    null
  );
}

export function partitionUnits(units: readonly UnitView[]): PartitionedUnits {
  const failed = units.filter((unit) => isFailed(unit.state));
  const finished = units.filter((unit) => isFinished(unit.state));
  const active = units.filter((unit) => !isFailed(unit.state) && !isFinished(unit.state));
  const focus = pickFocus(active);
  // `sort` es estable: dentro de cada rango se conserva el orden del store.
  const upcoming = active
    .filter((unit) => unit !== focus)
    .sort((a, b) => upcomingRank(a.state) - upcomingRank(b.state));
  return { failed, focus, upcoming, finished };
}
