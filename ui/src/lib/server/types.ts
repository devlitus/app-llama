// Espejo de la serialización serde de Rust (sin `rename_all`, salvo `ProviderStatus`, en
// snake_case). Las formas exactas están fijadas por los tests `json_perfil_para_la_ui`,
// `json_profile_view_para_la_ui`, `json_field_error_para_la_ui` (src-tauri, perfiles) y
// `json_server_state_para_la_ui`, `json_log_line_para_la_ui`, `json_logs_dto_para_la_ui`
// (src-tauri, servidor): si cambian allí, hay que actualizar este fichero.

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
  /** `0`: desactivado. */
  top_k: number;
  min_p: number;
  repeat_penalty: number;
}

export type ProviderStatus = "gguf" | "hugging_face" | "pending" | "none" | "restricted" | "unavailable";

/** `null`: el proveedor no publica ese ajuste. */
export interface ProviderSampling {
  temperature: number | null;
  top_p: number | null;
  top_k: number | null;
  min_p: number | null;
  repeat_penalty: number | null;
}

export interface ProviderView {
  status: ProviderStatus;
  repo: string | null;
  values: ProviderSampling;
}

export interface ProfileView {
  profile: ModelProfile;
  saved: boolean;
  provider: ProviderView;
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
