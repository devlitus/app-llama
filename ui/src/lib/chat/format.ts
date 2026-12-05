import type { Timings } from "./types";

const MS_PER_SECOND = 1000;
const FAST_TOKENS_PER_SECOND = 10;

const integer = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function formatSpeed(tokensPerSecond: number): string {
  return tokensPerSecond >= FAST_TOKENS_PER_SECOND
    ? integer.format(tokensPerSecond)
    : oneDecimal.format(tokensPerSecond);
}

/** Línea de métricas de una respuesta; sin duración medida solo se informa de los tokens. */
export function formatMetrics(timings: Timings): string {
  const tokens = `${integer.format(timings.predicted_n)} tok`;
  if (timings.predicted_ms === 0) {
    return tokens;
  }
  const speed = (timings.predicted_n * MS_PER_SECOND) / timings.predicted_ms;
  const seconds = timings.predicted_ms / MS_PER_SECOND;
  return `${tokens} · ${formatSpeed(speed)} tok/s · ${oneDecimal.format(seconds)} s`;
}

const CONTEXT_WARN_PERCENT = 80;

export type ContextView =
  | { text: string; percent: null }
  | { text: string; percent: number; percentLabel: string; value: number; max: number; warn: boolean };

/** Uso del contexto tras la última respuesta; sin tamaño de contexto no hay porcentaje ni barra. */
export function contextView(used: number | null, ctxSize: number | null): ContextView {
  if (ctxSize === null) {
    return { text: "Sin datos", percent: null };
  }
  const tokens = used ?? 0;
  const percent = Math.min(100, Math.round((tokens * 100) / ctxSize));
  return {
    text: `${integer.format(tokens)} / ${integer.format(ctxSize)} tokens`,
    percent,
    percentLabel: `${percent} %`,
    value: Math.min(tokens, ctxSize),
    max: ctxSize,
    warn: percent >= CONTEXT_WARN_PERCENT,
  };
}
