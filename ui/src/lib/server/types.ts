// Espejo de la serialización serde de Rust (sin `rename_all`). Las formas exactas están fijadas
// por los tests `json_perfil_para_la_ui`, `json_field_error_para_la_ui` (src-tauri, perfiles) y
// `json_server_state_para_la_ui`, `json_log_line_para_la_ui`, `json_logs_dto_para_la_ui`,
// `json_running_server_para_la_ui` (src-tauri, servidor): si cambian allí, hay que actualizar este fichero.

export type GpuLayers = "Auto" | "All" | { Exact: number };

export type FlashAttn = "Auto" | "On" | "Off";

export interface ModelProfile {
  ctx_size: number;
  n_gpu_layers: GpuLayers;
  /** `null`: llama-server elige los hilos. */
  threads: number | null;
  batch_size: number;
  port: number;
  flash_attn: FlashAttn;
  /** `null`: se usa la plantilla del propio modelo. */
  chat_template: string | null;
  temperature: number;
  top_p: number;
}

export interface FieldError {
  field: string;
  reason: string;
}

export type ServerErrorKind =
  | "PortBusy"
  | "BinaryNotFound"
  | "SpawnFailed"
  | "Exited"
  | "Unreachable"
  | "HealthFailed";

export type ServerState =
  | "Stopped"
  | { Starting: { port: number } }
  | { Ready: { port: number } }
  | "Stopping"
  | { Error: { kind: ServerErrorKind; message: string; suggested_port: number | null } };

export type LogStream = "Stdout" | "Stderr";

export interface LogLine {
  seq: number;
  stream: LogStream;
  text: string;
}

export interface LogsDto {
  lines: LogLine[];
  dropped: number;
}

export interface RunningServerInfo {
  /** Nombre del fichero GGUF (no la ruta) con el que se lanzó el servidor. */
  model_file: string;
  ready: boolean;
  ctx_size: number;
  temperature: number;
}
