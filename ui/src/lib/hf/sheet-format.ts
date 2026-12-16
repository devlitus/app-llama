import type { SheetSource, SourceStatus } from "./types";

const settingNumber = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

const PIPELINE_LABELS: Record<string, string> = {
  "text-generation": "Generación de texto",
  "image-text-to-text": "Imagen y texto a texto",
};

const SOURCE_LABELS: Record<SheetSource, string> = {
  base: "Modelo base",
  gguf: "Repositorio GGUF",
};

export type SheetBlock = "training" | "settings" | "provider";

const MISSING_MESSAGES: Record<SheetBlock, string> = {
  training: "El proveedor no publica una descripción en su ficha",
  settings: "El proveedor no publica ajustes de generación",
  provider: "Sin datos del proveedor",
};

const RESTRICTED_MESSAGE =
  "Repositorio restringido: configura tu token de Hugging Face en Ajustes para leer la ficha del proveedor";

export function formatSetting(value: number): string {
  return settingNumber.format(value);
}

export function pipelineLabel(tag: string | null): string | null {
  return tag === null ? null : (PIPELINE_LABELS[tag] ?? tag);
}

export function sourceLabel(source: SheetSource): string {
  return SOURCE_LABELS[source];
}

export function blockStatusMessage(block: SheetBlock, status: SourceStatus): string | null {
  if (status === "ok") return null;
  return status === "restricted" ? RESTRICTED_MESSAGE : MISSING_MESSAGES[block];
}

export function chatTemplateLabel(included: boolean): string {
  return included ? "Incluida en el GGUF" : "No incluida: se usará chatml al ejecutar";
}
