import { isErrorPayload } from "../errors";
import { formatSetting } from "../hf/sheet-format";
import type { TokenStatus } from "../hf/types";
import type {
  FieldError,
  LogLine,
  LogsDto,
  ModelProfile,
  ProfileView,
  ProviderSampling,
  ProviderView,
  ServerState,
} from "./types";

export const LOG_CAPACITY = 2000;

export interface LogBuffer {
  lines: LogLine[];
  /** Líneas descartadas por el búfer (las del backend y las recortadas aquí). */
  dropped: number;
}

export type StatusTone = "neutral" | "busy" | "success" | "error";

export interface StatusView {
  label: string;
  tone: StatusTone;
  canStart: boolean;
  canStop: boolean;
  /** Solo hay puerto utilizable cuando el servidor está listo. */
  port: number | null;
}

export function statusView(state: ServerState): StatusView {
  if (state === "Stopped") {
    return { label: "Detenido", tone: "neutral", canStart: true, canStop: false, port: null };
  }
  if (state === "Stopping") {
    return { label: "Parando", tone: "busy", canStart: false, canStop: false, port: null };
  }
  if ("Starting" in state) {
    return { label: "Cargando", tone: "busy", canStart: false, canStop: true, port: null };
  }
  if ("Ready" in state) {
    return {
      label: "Listo",
      tone: "success",
      canStart: false,
      canStop: true,
      port: state.Ready.port,
    };
  }
  return { label: "Error", tone: "error", canStart: true, canStop: false, port: null };
}

// Misma URL que `endpoint_url` del core; la UI solo la muestra.
export function endpointUrl(port: number): string {
  return `http://127.0.0.1:${port}/v1`;
}

export function droppedLabel(dropped: number): string | null {
  if (dropped === 0) return null;
  return dropped === 1 ? "1 línea descartada" : `${dropped} líneas descartadas`;
}

export type LogFilter = "all" | "stderr";

export function visibleLines(lines: readonly LogLine[], filter: LogFilter): readonly LogLine[] {
  if (filter === "all") return lines;
  return lines.filter((line) => line.stream === "Stderr");
}

export type LogTone = "error" | "warning" | "info";

// llama-server antepone una marca de tiempo y la letra de nivel (`0.04.168 I ...`).
const LEVEL_PATTERN = /^(?:\d+(?:\.\d+){2,3}\s+)?([IWED])\s/;

const TONE_BY_LEVEL: Record<string, LogTone> = { E: "error", W: "warning", I: "info", D: "info" };

/** El nivel de la línea manda; el stream solo decide cuando la línea no lo trae. */
export function logTone(line: LogLine): LogTone {
  const level = LEVEL_PATTERN.exec(line.text)?.[1];
  if (level !== undefined) return TONE_BY_LEVEL[level];
  return line.stream === "Stderr" ? "error" : "info";
}

export function emptyLogLabel(filter: LogFilter): string {
  return filter === "all" ? "Sin registro todavía" : "No hay líneas de stderr";
}

export type ServerFailure = Extract<ServerState, { Error: unknown }>["Error"];

export function serverFailureOf(state: ServerState): ServerFailure | null {
  if (typeof state === "string" || !("Error" in state)) return null;
  return state.Error;
}

/** Solo un puerto ocupado con perfil cargado permite reintentar con otro puerto. */
export function suggestedPortFor(failure: ServerFailure | null, hasProfile: boolean): number | null {
  if (failure === null || failure.kind !== "PortBusy" || !hasProfile) return null;
  return failure.suggested_port;
}

/** Plantillas integradas de llama.cpp que ofrece el formulario; `null` en el perfil es "la del modelo". */
export const CHAT_TEMPLATES = ["chatml", "llama3", "mistral-v7", "gemma", "phi4", "deepseek3"] as const;

const NOT_AN_INTEGER = "Introduce un número entero";
const NOT_A_NUMBER = "Introduce un número";

function numericError(field: string, value: number, isValid: (n: number) => boolean, reason: string): FieldError[] {
  return isValid(value) ? [] : [{ field, reason }];
}

const integerError = (field: string, value: number) =>
  numericError(field, value, Number.isInteger, NOT_AN_INTEGER);
const decimalError = (field: string, value: number) =>
  numericError(field, value, Number.isFinite, NOT_A_NUMBER);

/** Solo comprueba el tipo (entero o número), en el orden del formulario; los rangos los valida Rust. */
export function validateProfile(draft: ModelProfile): FieldError[] {
  return [
    ...integerError("ctx_size", draft.ctx_size),
    ...(typeof draft.n_gpu_layers === "object" ? integerError("n_gpu_layers", draft.n_gpu_layers.Exact) : []),
    ...(draft.threads === null ? [] : integerError("threads", draft.threads)),
    ...integerError("batch_size", draft.batch_size),
    ...integerError("port", draft.port),
    ...decimalError("temperature", draft.temperature),
    ...decimalError("top_p", draft.top_p),
    ...integerError("top_k", draft.top_k),
    ...decimalError("min_p", draft.min_p),
    ...decimalError("repeat_penalty", draft.repeat_penalty),
  ];
}

function publishedValues(values: ProviderSampling): Partial<ModelProfile> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));
}

export function applyProviderValues(draft: ModelProfile, values: ProviderSampling): ModelProfile {
  return { ...draft, ...publishedValues(values) };
}

function isDeepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) return false;
  const entries = Object.entries(left);
  const other = right as Record<string, unknown>;
  return (
    entries.length === Object.keys(other).length &&
    entries.every(([key, value]) => isDeepEqual(value, other[key]))
  );
}

export function differsFromProvider(draft: ModelProfile, values: ProviderSampling): boolean {
  return !isDeepEqual(applyProviderValues(draft, values), draft);
}

const SAMPLING_LABELS: readonly [keyof ProviderSampling, string][] = [
  ["temperature", "temperatura"],
  ["top_p", "top-p"],
  ["top_k", "top-k"],
  ["min_p", "min-p"],
  ["repeat_penalty", "penalización"],
];

export function providerValuesLabel(values: ProviderSampling): string {
  return SAMPLING_LABELS.flatMap(([field, label]) => {
    const value = values[field];
    return value === null ? [] : [`${label} ${formatSetting(value)}`];
  }).join(" · ");
}

export interface ProviderNote {
  text: string;
  /** `apply` solo procede si además el borrador difiere del proveedor (`differsFromProvider`). */
  action: "apply" | "retry" | "open" | null;
}

/** `unknown`: el estado del token aún no se ha podido comprobar. */
export type TokenAccess = "unknown" | "missing" | "invalid" | "present";

export function tokenAccess(status: TokenStatus): TokenAccess {
  if (!status.present) return "missing";
  return status.invalid ? "invalid" : "present";
}

const ACCESS_DENIED_CODES: readonly string[] = ["Unauthorized", "Forbidden"];

export function isAccessDenied(failure: unknown): boolean {
  return isErrorPayload(failure) && ACCESS_DENIED_CODES.includes(failure.code);
}

const TOKEN_ADVICE: Record<TokenAccess, string> = {
  unknown: "",
  missing: ". Falta el token de Hugging Face en Ajustes",
  invalid: ". Hugging Face no reconoce el token guardado: cámbialo en Ajustes",
  present:
    ". El token guardado no da acceso: puede que tengas que aceptar las condiciones en la página del modelo o en la de su modelo base",
};

function recommendedNote(source: string, values: ProviderSampling): ProviderNote {
  return {
    text: `Recomendados por el proveedor (${source}): ${providerValuesLabel(values)}`,
    action: "apply",
  };
}

/** `failed`: la consulta a Hugging Face ha fallado; solo lo sabe la UI. */
export function providerNote(view: ProviderView, failed: boolean, token: TokenAccess): ProviderNote {
  if (failed) return { text: "No se pudieron consultar los valores del proveedor", action: "retry" };
  switch (view.status) {
    case "gguf":
      return recommendedNote("metadatos del GGUF", view.values);
    case "hugging_face":
      return recommendedNote(`Hugging Face · ${view.repo}`, view.values);
    case "pending":
      return { text: "Buscando los valores del proveedor…", action: null };
    case "none":
      return { text: "El proveedor no publica ajustes recomendados: se usan los de la app", action: "open" };
    case "restricted":
      return {
        text: `Sin acceso al repositorio del proveedor: se usan los valores de la app${TOKEN_ADVICE[token]}`,
        action: "open",
      };
    case "unavailable":
      return { text: "Modelo sin proveedor conocido: se usan los valores de la app", action: null };
  }
}

/** La vista refrescada solo sustituye al borrador si no hay nada del usuario que perder. */
export function shouldAdoptRefreshed(loaded: ProfileView, draft: ModelProfile, refreshed: ProfileView): boolean {
  return !loaded.saved && !refreshed.saved && isDeepEqual(draft, loaded.profile);
}

function trimToCapacity(lines: LogLine[], dropped: number, capacity: number): LogBuffer {
  const excess = Math.max(0, lines.length - capacity);
  return { lines: lines.slice(excess), dropped: dropped + excess };
}

// Los eventos pueden adelantarse a la respuesta de `server_logs`: se conservan las líneas
// recibidas posteriores al snapshot en vez de reemplazarlas.
export function mergeLogs(snapshot: LogsDto, received: readonly LogLine[]): LogBuffer {
  const last = snapshot.lines.at(-1);
  const newer = last === undefined ? received : received.filter((line) => line.seq > last.seq);
  return trimToCapacity([...snapshot.lines, ...newer], snapshot.dropped, LOG_CAPACITY);
}

// `seq` crece sin saltos atrás: una línea no posterior a la última ya está en el búfer (carrera
// entre el snapshot de `server_logs` y los eventos `server://log`).
export function appendLog(
  lines: readonly LogLine[],
  dropped: number,
  line: LogLine,
  capacity: number,
): LogBuffer {
  const last = lines.at(-1);
  if (last !== undefined && line.seq <= last.seq) return { lines: [...lines], dropped };
  return trimToCapacity([...lines, line], dropped, capacity);
}
