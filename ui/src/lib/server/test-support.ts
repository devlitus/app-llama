import type { ModelProfile } from "./types";

export function defaultProfile(overrides: Partial<ModelProfile> = {}): ModelProfile {
  return {
    ctx_size: 8192,
    n_gpu_layers: "Auto",
    threads: null,
    batch_size: 2048,
    port: 8080,
    flash_attn: "Auto",
    chat_template: null,
    temperature: 0.8,
    top_p: 0.95,
    ...overrides,
  };
}
