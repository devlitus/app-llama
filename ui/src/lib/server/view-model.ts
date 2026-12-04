import type { LogLine, LogsDto, ServerState } from "./types";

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
