import type { ModelProfile, ProfileView, ProviderSampling, ProviderView } from "./types";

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
    top_k: 40,
    min_p: 0.05,
    repeat_penalty: 1,
    ...overrides,
  };
}

export function providerSampling(overrides: Partial<ProviderSampling> = {}): ProviderSampling {
  return {
    temperature: null,
    top_p: null,
    top_k: null,
    min_p: null,
    repeat_penalty: null,
    ...overrides,
  };
}

export function providerView(overrides: Partial<ProviderView> = {}): ProviderView {
  return { status: "unavailable", repo: null, values: providerSampling(), ...overrides };
}

export function profileView(overrides: Partial<ProfileView> = {}): ProfileView {
  return { profile: defaultProfile(), saved: false, provider: providerView(), ...overrides };
}
