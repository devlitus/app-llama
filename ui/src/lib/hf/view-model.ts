import { errorMessage } from "../errors";
import type {
  Fit,
  FitHint,
  MemoryBudget,
  MemoryEstimate,
  ModelInfo,
  ModelSummary,
  SearchItem,
  TokenStatus,
} from "./types";

const LOCALE = "es-ES";
const BYTES_PER_GIB = 1024 ** 3;
const THOUSAND = 1_000;
const MILLION = 1_000_000;

const oneDecimal = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const compact = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });

const FIT_LABELS: Record<Fit, string> = {
  Gpu: "Cabe en GPU",
  Ram: "Cabe en RAM",
  NoFit: "No cabe",
};

export function formatGiB(bytes: number): string {
  return `${oneDecimal.format(bytes / BYTES_PER_GIB)} GiB`;
}

// Se decide la escala con el valor ya redondeado a un decimal en miles, para no mostrar «1000 mil».
const ROUNDED_THOUSANDS_PER_MILLION = 10_000;

export function formatCount(count: number): string {
  const tenthsOfThousand = Math.round(count / (THOUSAND / 10));
  if (tenthsOfThousand >= ROUNDED_THOUSANDS_PER_MILLION) return `${compact.format(count / MILLION)} M`;
  if (count >= THOUSAND) return `${compact.format(count / THOUSAND)} mil`;
  return compact.format(count);
}

export function estimateLabel(estimate: MemoryEstimate): string {
  const qualifier = estimate.kv_included ? "orientativa" : "sin caché KV";
  return `≈ ${formatGiB(estimate.bytes)} (${qualifier})`;
}

export function fitLabel(fit: Fit | null): string | null {
  return fit === null ? null : FIT_LABELS[fit];
}

export function fitHintBadge(hint: FitHint | null): string | null {
  const label = hint === null ? null : fitLabel(hint.fit);
  return label === null ? null : `≈ ${label}`;
}

export function fitHintTitle(hint: FitHint): string {
  return `Orientativa: estimada para una cuantización Q4_K_M típica (≈ ${formatGiB(hint.estimate.bytes)})`;
}

export type FitTone = "gpu" | "ram" | "nofit";

const FIT_TONES: Record<Fit, FitTone> = { Gpu: "gpu", Ram: "ram", NoFit: "nofit" };

export function fitTone(fit: Fit | null): FitTone | null {
  return fit === null ? null : FIT_TONES[fit];
}

export function splitRepoId(id: string): { author: string | null; name: string } {
  const slash = id.indexOf("/");
  if (slash <= 0 || slash === id.length - 1) return { author: null, name: id };
  return { author: id.slice(0, slash), name: id.slice(slash + 1) };
}

export function resultSubtitle(model: ModelSummary): string {
  const parts = [splitRepoId(model.id).author, model.gguf?.architecture];
  return parts.filter((part): part is string => !!part).join(" · ");
}

export function searchRowLabel({ model, hint }: SearchItem): string {
  const parts = [
    model.id,
    `${formatCount(model.downloads)} descargas`,
    `${formatCount(model.likes)} likes`,
    fitHintBadge(hint),
    model.gated !== "Open" ? "Restringido" : null,
  ];
  return parts.filter((part) => part !== null).join(", ");
}

export function budgetLegend(budget: MemoryBudget): string {
  const { gpu_bytes, ram_bytes, unified, usable_percent } = budget;
  const share = `${usable_percent} % del total`;
  if (unified && gpu_bytes !== null) {
    return `Memoria unificada: comparado con ${formatGiB(gpu_bytes)} utilizables (${share})`;
  }
  if (gpu_bytes !== null && ram_bytes !== null) {
    return `Comparado con ${formatGiB(gpu_bytes)} de VRAM y ${formatGiB(ram_bytes)} de RAM utilizables (${share})`;
  }
  if (ram_bytes !== null) {
    return `VRAM desconocida: solo se compara con la RAM (${formatGiB(ram_bytes)} utilizables, ${share})`;
  }
  if (gpu_bytes !== null) {
    return `Comparado con ${formatGiB(gpu_bytes)} de VRAM utilizables (${share}); RAM desconocida`;
  }
  return "No se pudo detectar la memoria del equipo";
}

export function detailTags({ gguf, license, downloads, likes }: ModelInfo): string[] {
  const architecture = gguf?.architecture;
  const context = gguf?.context_length;
  return [
    architecture ? `Arquitectura ${architecture}` : "Arquitectura desconocida",
    context != null ? `Contexto ${context} tokens` : "Contexto desconocido",
    license ? `Licencia ${license}` : "Licencia desconocida",
    `${formatCount(downloads)} descargas`,
    `${formatCount(likes)} likes`,
  ];
}

export interface MemoryUsage {
  percent: number;
  label: string;
}

function usageBase({ gpu_bytes, ram_bytes, unified }: MemoryBudget): { bytes: number; name: string } | null {
  if (unified && gpu_bytes !== null) return { bytes: gpu_bytes, name: "memoria utilizable" };
  if (gpu_bytes !== null) return { bytes: gpu_bytes, name: "VRAM utilizable" };
  if (ram_bytes !== null) return { bytes: ram_bytes, name: "RAM utilizable" };
  return null;
}

export function memoryUsage(estimate: MemoryEstimate, budget: MemoryBudget): MemoryUsage | null {
  const base = usageBase(budget);
  if (base === null || base.bytes <= 0) return null;
  const raw = Math.round((estimate.bytes * 100) / base.bytes);
  const percent = Math.min(100, raw);
  return { percent, label: raw > 100 ? `Supera la ${base.name}` : `${percent} % de la ${base.name}` };
}

const TOKEN_FORMAT = /^hf_[A-Za-z0-9]{30,}$/;
const INVALID_TOKEN = "Token no válido";

// Mismo conjunto que `trim_token` de `HfToken::parse` (Rust): espacios Unicode y BOM.
// `\s` de JS ya incluye U+FEFF pero no U+0085, que Rust sí recorta.
export function trimToken(token: string): string {
  return token.replace(/^[\s\u0085]+|[\s\u0085]+$/g, "");
}

export function isValidTokenFormat(token: string): boolean {
  return TOKEN_FORMAT.test(trimToken(token));
}

export function tokenStatusLabel(status: TokenStatus): string {
  if (!status.present) return "Sin token";
  if (status.invalid) return INVALID_TOKEN;
  if (status.user) return `Conectado como ${status.user}`;
  return "Token guardado (sin verificar)";
}

export function tokenSaveErrorMessage(error: unknown): string {
  const unauthorized = typeof error === "object" && error !== null && "code" in error && error.code === "Unauthorized";
  return unauthorized ? INVALID_TOKEN : errorMessage(error);
}
