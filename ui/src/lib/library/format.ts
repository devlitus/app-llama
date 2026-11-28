import type { GgufSummary, ModelStatus } from "./types";

export const NO_VALUE = "—";

const MILLION = 1e6;
const BILLION = 1e9;

export function formatParams(count: number): string {
  if (count === 0) return NO_VALUE;
  if (count < MILLION) return String(count);
  if (count < BILLION) return `${Math.round(count / MILLION)} M`;
  return `${(count / BILLION).toFixed(1).replace(".", ",")} B`;
}

export function parametersLabel(summary: GgufSummary | null): string {
  if (summary === null) return NO_VALUE;
  if (summary.parameter_count === 0) return summary.size_label ?? NO_VALUE;
  return formatParams(summary.parameter_count);
}

export function statusLabel(status: ModelStatus): string {
  if (status === "Ready") return "Listo";
  if (status === "Missing") return "El fichero ya no existe";
  if ("Invalid" in status) return `No válido: ${status.Invalid.reason}`;
  return `Incompleto: ${missingShards(status.Incomplete.missing)}`;
}

function missingShards(missing: readonly number[]): string {
  if (missing.length === 1) return `falta el shard ${missing[0]}`;
  const last = missing[missing.length - 1];
  return `faltan los shards ${missing.slice(0, -1).join(", ")} y ${last}`;
}
