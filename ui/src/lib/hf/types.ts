// Espejo de la serialización serde de Rust (sin `rename_all`). La forma exacta está fijada por los
// tests `json_*_para_la_ui` de `src-tauri/src/commands/hf.rs`.

export type Gated = "Open" | "Auto" | "Manual";
export type SortBy = "downloads" | "likes";
export type Fit = "Gpu" | "Ram" | "NoFit";

export interface GgufInfo {
  total: number | null;
  architecture: string | null;
  context_length: number | null;
  has_chat_template: boolean;
  eos_token: string | null;
}

export interface ModelSummary {
  id: string;
  downloads: number;
  likes: number;
  gated: Gated;
  last_modified: string | null;
  pipeline_tag: string | null;
  gguf: GgufInfo | null;
}

export interface MemoryEstimate {
  bytes: number;
  kv_included: boolean;
}

export interface FitHint {
  estimate: MemoryEstimate;
  fit: Fit | null;
}

export interface SearchItem {
  model: ModelSummary;
  hint: FitHint | null;
}

export interface HiddenCounts {
  no_fit: number;
  unknown_size: number;
}

export interface SearchPage {
  items: SearchItem[];
  next: string | null;
  hidden: HiddenCounts;
  fit_filter: boolean;
}

export interface MemoryBudget {
  gpu_bytes: number | null;
  ram_bytes: number | null;
  unified: boolean;
  usable_percent: number;
}

export interface GgufPart {
  path: string;
  size: number;
  sha256: string | null;
}

export interface GgufVariant {
  name: string;
  quant: string | null;
  parts: GgufPart[];
  total_bytes: number;
  complete: boolean;
}

export interface DownloadRequest {
  repo_id: string;
  revision: string;
  parts: GgufPart[];
}

export interface VariantView {
  variant: GgufVariant;
  estimate: MemoryEstimate;
  fit: Fit | null;
  recommended: boolean;
}

export interface ModelInfo {
  id: string;
  gated: Gated;
  downloads: number;
  likes: number;
  gguf: GgufInfo | null;
  license: string | null;
  license_name: string | null;
  sha: string | null;
  author: string | null;
  base_model: string | null;
  pipeline_tag: string | null;
  datasets: string[];
  languages: string[];
  tags: string[];
  params_total: number | null;
}

export interface ModelDetail {
  info: ModelInfo;
  ctx: number;
  budget: MemoryBudget;
  variants: VariantView[];
  revision: string;
}

export interface TokenStatus {
  present: boolean;
  user: string | null;
  invalid: boolean;
}

export interface WhoAmI {
  name: string;
  role: string | null;
}

export type SourceStatus = "ok" | "missing" | "restricted";
export type SheetSource = "base" | "gguf";
export type ContextSource = "gguf_metadata" | "config";
export type CardSectionKind = "description" | "intended_use" | "limitations" | "training";

export interface CardSection {
  kind: CardSectionKind;
  text: string;
}

export interface ArchitectureInfo {
  architectures: string[];
  model_type: string | null;
  num_hidden_layers: number | null;
  hidden_size: number | null;
  num_attention_heads: number | null;
  num_key_value_heads: number | null;
  num_experts: number | null;
  max_position_embeddings: number | null;
  vocab_size: number | null;
}

export interface GenerationDefaults {
  temperature: number | null;
  top_p: number | null;
  top_k: number | null;
  min_p: number | null;
  repetition_penalty: number | null;
  max_new_tokens: number | null;
  do_sample: boolean | null;
}

export interface TrainingSheet {
  status: SourceStatus;
  source: SheetSource;
  summary: string | null;
  sections: CardSection[];
  task: string | null;
  params_total: number | null;
  languages: string[];
  datasets: string[];
  architecture: ArchitectureInfo;
  architecture_status: SourceStatus;
  architecture_source: SheetSource;
  gguf_architecture: string | null;
  context_length: number | null;
  context_source: ContextSource | null;
}

export interface SettingsSheet {
  status: SourceStatus;
  source: SheetSource;
  values: GenerationDefaults | null;
}

export interface ProviderSheet {
  status: SourceStatus;
  source: SheetSource;
  provider: string | null;
  license: string | null;
  license_name: string | null;
  eos_token: string | null;
  gated: Gated;
  tags: string[];
  chat_template_included: boolean;
}

export interface TechSheet {
  base_repo: string | null;
  quantizer: string | null;
  training: TrainingSheet;
  settings: SettingsSheet;
  provider: ProviderSheet;
}
