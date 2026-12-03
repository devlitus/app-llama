import { NO_VALUE, parametersLabel } from "./format";
import type { GgufSummary, ModelStatus } from "./types";

export type StatusTone = "warning" | "danger";

export function cardSpecs(summary: GgufSummary | null): string {
  const parameters = parametersLabel(summary);
  return [summary?.architecture ?? null, parameters === NO_VALUE ? null : parameters]
    .filter((part) => part !== null)
    .join(" · ");
}

export function statusTone(status: ModelStatus): StatusTone | null {
  if (status === "Ready") return null;
  if (status === "Missing" || "Invalid" in status) return "danger";
  return "warning";
}

export function revealLabel(name: string): string {
  return `Abrir carpeta de ${name}`;
}

export function deleteLabel(name: string): string {
  return `Borrar ${name}`;
}
