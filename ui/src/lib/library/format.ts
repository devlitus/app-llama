import { formatBytes } from "../downloads/format";
import type { GgufSummary, LibraryEntry, ModelStatus } from "./types";

export const NO_VALUE = "—";

const MILLION = 1e6;
const BILLION = 1e9;
const MILLIONS_PER_BILLION = 1000;

export function formatParams(count: number): string {
  if (count === 0) return NO_VALUE;
  if (count < MILLION) return String(count);
  const millions = Math.round(count / MILLION);
  if (millions < MILLIONS_PER_BILLION) return `${millions} M`;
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

function filesLabel(count: number): string {
  return count === 1 ? "1 fichero" : `${count} ficheros`;
}

export function deleteConfirmation(entry: LibraryEntry): string {
  const size = formatBytes(entry.total_bytes);
  const files = filesLabel(entry.files.length);
  if (entry.origin === "Referenced") {
    return `¿Quitar «${entry.display_name}» de la biblioteca? Solo se quitará de la lista: no se borrará el fichero de su ubicación (${files}, ${size}).`;
  }
  const verb = entry.files.length === 1 ? "Se borrará" : "Se borrarán";
  return `¿Borrar «${entry.display_name}» del disco? ${verb} ${files} (${size}).`;
}

export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
