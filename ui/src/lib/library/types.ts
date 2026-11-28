// Espejo del JSON que fijan los tests `json_library_entry_para_la_ui`, `json_library_status_con_datos`,
// `json_models_dir_para_la_ui` y `json_import_progress_para_la_ui` de `src-tauri/src/commands/library.rs`.
// Serde por defecto: las variantes con datos son `{ Variante: datos }`.

export type ModelOrigin = "Local" | "Referenced";

export type ModelStatus =
  | "Ready"
  | "Missing"
  | { Incomplete: { missing: number[] } }
  | { Invalid: { reason: string } };

export interface SplitMeta {
  no: number;
  count: number;
  tensors_count: number;
}

// Con un shard 1 ausente el resumen sale del shard 2 y puede no tener arquitectura ni nombre.
export interface GgufSummary {
  version: number;
  architecture: string | null;
  name: string | null;
  context_length: number | null;
  block_count: number | null;
  parameter_count: number;
  size_label: string | null;
  quantization: string | null;
  chat_template: string | null;
  split: SplitMeta | null;
  tensor_count: number;
}

export interface LibraryEntry {
  id: string;
  display_name: string;
  origin: ModelOrigin;
  files: string[];
  total_bytes: number;
  shards: number;
  summary: GgufSummary | null;
  status: ModelStatus;
}

export interface ModelsDirDto {
  path: string;
  is_default: boolean;
}

export interface ImportProgressDto {
  copied: number;
  total: number;
}

export type ImportMode = "copy" | "reference";
