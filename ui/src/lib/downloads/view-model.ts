import { formatEta, formatSpeed } from "./format";
import type { PhaseProgress, UnitView } from "./store.svelte";
import type { FailureKind, FileSnapshot, UnitState } from "./types";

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

export interface MainProgress {
  value: number;
  max: number;
}

export type PhaseId = "download" | "verify" | "library";

export interface PhaseStep {
  id: PhaseId;
  label: string;
  status: "done" | "current" | "pending";
  detail: string;
}

function bytesOnDisk(files: readonly FileSnapshot[]): number {
  return files
    .filter((file) => file.status !== "Pending")
    .reduce((sum, file) => sum + file.size, 0);
}

// Sin evento de descarga, la barra sale del snapshot.
export function mainProgress(unit: UnitView): MainProgress {
  const download = unit.progress?.download;
  return download
    ? { value: download.downloaded_bytes, max: download.total_bytes }
    : { value: bytesOnDisk(unit.files), max: unit.total_bytes };
}

// Se trunca para no mostrar "100 %" antes de terminar.
export function progressPercent(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.min(100, Math.floor((value * 100) / max));
}

export function rateDetail(rate: Pick<PhaseProgress, "bytes_per_sec" | "eta_secs">): string {
  const speed = formatSpeed(rate.bytes_per_sec);
  return rate.eta_secs === null ? speed : `${speed} · quedan ${formatEta(rate.eta_secs)}`;
}

const IN_PROGRESS = "En curso";
const PENDING = "Pendiente";

function verifyDetail(verify: PhaseProgress | undefined): string {
  if (!verify) return IN_PROGRESS;
  const percent = progressPercent(verify.downloaded_bytes, verify.total_bytes);
  return `${percent} % · ${rateDetail(verify)}`;
}

export function phaseSteps(unit: UnitView): PhaseStep[] {
  const library: PhaseStep = {
    id: "library",
    label: "3 · En Biblioteca",
    status: "pending",
    detail: PENDING,
  };
  if (!isVerifying(unit)) {
    const download = unit.progress?.download;
    return [
      {
        id: "download",
        label: "1 · Descarga",
        status: "current",
        detail: download ? rateDetail(download) : IN_PROGRESS,
      },
      { id: "verify", label: "2 · Verificación SHA256", status: "pending", detail: PENDING },
      library,
    ];
  }
  return [
    { id: "download", label: "1 · Descarga", status: "done", detail: "Completada" },
    {
      id: "verify",
      label: "2 · Verificación SHA256",
      status: "current",
      detail: verifyDetail(unit.progress?.verify),
    },
    library,
  ];
}

export function focusEyebrow(unit: UnitView): string {
  return isVerifying(unit) ? "Verificando ahora" : "Descargando ahora";
}

export function focusSubtitle(unit: UnitView): string {
  const [first] = unit.files;
  if (!first) return unit.repo_id;
  const parts = [unit.repo_id, first.relative_path];
  if (unit.files.length > 1) parts.push(`${unit.files.length} partes`);
  return parts.join(" · ");
}
