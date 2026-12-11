// Espejo de la serialización serde de Rust. Las formas exactas están fijadas por los tests
// `json_chat_event_para_la_ui`, `json_chat_error_kind_para_la_ui` y `json_chat_message_desde_la_ui`
// (crates/core/src/chat/types.rs): si cambian allí, hay que actualizar este fichero.

export type Role = "system" | "user" | "assistant";

export interface ChatMessage {
  role: Role;
  content: string;
}

/** `"Ipc"` solo existe en la UI: rechazos de `invoke` que no son un `ErrorPayload`. */
export const CHAT_ERROR_KINDS = [
  "NotReady",
  "AlreadyGenerating",
  "Connect",
  "Http",
  "Server",
  "Interrupted",
  "Protocol",
  "InvalidSampling",
  "Ipc",
] as const;

export type ChatErrorKind = (typeof CHAT_ERROR_KINDS)[number];

/** Medidas de llama-server para una respuesta completa; `predicted_ms` va redondeado. */
export interface Timings {
  prompt_n: number;
  cache_n: number;
  predicted_n: number;
  predicted_ms: number;
}

export type ChatEvent =
  | { type: "Delta"; content: string }
  | { type: "Reasoning"; content: string }
  | { type: "Done"; finish_reason: string | null; timings: Timings | null }
  | { type: "Cancelled" }
  | { type: "Error"; kind: ChatErrorKind; message: string };

/** Sobrescrituras de sesión del muestreo; `null` deja el valor del perfil (o sin límite). */
export interface SamplingOverride {
  temperature: number | null;
  max_tokens: number | null;
}
