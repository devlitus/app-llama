import type { Timings } from "./types";

const MS_PER_SECOND = 1000;
const FAST_TOKENS_PER_SECOND = 10;

const integer = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const temperature = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

function formatSpeed(tokensPerSecond: number): string {
  // Se compara ya redondeado: 9,97 se mostraría como «10,0» en la rama decimal.
  const rounded = Math.round(tokensPerSecond * 10) / 10;
  return rounded >= FAST_TOKENS_PER_SECOND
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

export const MAX_TOKENS_UNLIMITED = 4160;

/** La última posición del deslizador significa "sin límite". */
export function maxTokensFromSlider(value: number): number | null {
  return value >= MAX_TOKENS_UNLIMITED ? null : value;
}

export function sliderFromMaxTokens(maxTokens: number | null): number {
  return maxTokens ?? MAX_TOKENS_UNLIMITED;
}

export function maxTokensLabel(maxTokens: number | null): string {
  return maxTokens === null ? "Sin límite" : String(maxTokens);
}

/** Un decimal como mínimo y dos como máximo, porque la temperatura avanza en pasos de 0,05. */
export function formatTemperature(value: number): string {
  return temperature.format(value);
}

/** Con sobrescritura se muestra su valor; si no, el del perfil (o "Perfil" si no hay servidor). */
export function temperatureLabel(override: number | null, profile: number | null): string {
  if (override !== null) {
    return formatTemperature(override);
  }
  return profile === null ? "Perfil" : `${formatTemperature(profile)} (perfil)`;
}
