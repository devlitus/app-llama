// Espejo de la serialización serde de Rust. Las formas exactas están fijadas por los tests
// `json_resumen_para_la_ui`, `json_detalle_para_la_ui`, `json_turno_iniciado_para_la_ui`,
// `json_resultado_de_turno_desde_la_ui` y `json_estado_de_mensaje_en_minusculas`
// (crates/core/src/history/types.rs) y `json_estado_del_historial_para_la_ui`
// (src-tauri/src/commands/history.rs): si cambian allí, hay que actualizar este fichero.

import type { Role, Timings } from "../chat/types";

export type MessageState = "complete" | "streaming" | "stopped" | "interrupted" | "error";

export interface ConversationSummary {
  id: number;
  title: string;
  model_file: string | null;
  /** Milisegundos desde la época Unix. */
  created_at: number;
  updated_at: number;
}

export interface StoredMessage {
  id: number;
  role: Role;
  content: string;
  reasoning: string;
  state: MessageState;
  error: string | null;
  finish_reason: string | null;
  timings: Timings | null;
}

/** El prompt de sistema es global y no forma parte del contrato. */
export interface ConversationDetail extends ConversationSummary {
  messages: StoredMessage[];
}

export interface TurnStarted {
  conversation: ConversationSummary;
  user_message_id: number;
  assistant_message_id: number;
}

export interface TurnOutcome {
  content: string;
  reasoning: string;
  state: MessageState;
  error: string | null;
  finish_reason: string | null;
  timings: Timings | null;
}

export interface HistoryStatus {
  available: boolean;
  recovered: boolean;
}
