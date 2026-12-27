import { describe, expect, it } from "vitest";
import type { HardwareInfo } from "../runtime/types";
import type { FitHint, MemoryBudget, MemoryEstimate, ModelInfo, ModelSummary } from "./types";
import {
  budgetLegend,
  detailTags,
  detailTitle,
  emptyListMessage,
  estimateLabel,
  fitHintBadge,
  fitHintTitle,
  fitLabel,
  isValidTokenFormat,
  tokenStatusLabel,
  tokenSaveErrorMessage,
  formatCount,
  fitTone,
  formatGiB,
  formatParams,
  hardwareStrip,
  hiddenExplanation,
  hiddenLabel,
  memoryUsage,
  resultSubtitle,
  searchRowLabel,
  splitRepoId,
  trimToken,
} from "./view-model";

const HINT_8B: FitHint = { estimate: { bytes: 6_481_006_131, kv_included: true }, fit: "Gpu" };

describe("formatGiB", () => {
  it("format_gib_one_decimal", () => {
    expect(formatGiB(5_993_741_824)).toBe("5,6 GiB");
  });

  it("format_gib_ctx_8192_example", () => {
    expect(formatGiB(6_530_612_736)).toBe("6,1 GiB");
  });

  it("format_gib_zero", () => {
    expect(formatGiB(0)).toBe("0,0 GiB");
  });

  it("format_gib_large", () => {
    expect(formatGiB(54_657_735_616)).toBe("50,9 GiB");
  });
});

describe("formatCount", () => {
  it("format_count_millions", () => {
    expect(formatCount(8_181_570)).toBe("8,2 M");
  });

  it("format_count_thousands", () => {
    expect(formatCount(12_345)).toBe("12,3 mil");
  });

  it("format_count_umbral_de_millon", () => {
    expect([999_960, 999_950, 999_949].map(formatCount)).toEqual(["1 M", "1 M", "999,9 mil"]);
  });

  it("format_count_millon_exacto", () => {
    expect(formatCount(1_000_000)).toBe("1 M");
  });

  it("format_count_small", () => {
    expect(formatCount(999)).toBe("999");
  });
});

describe("estimateLabel", () => {
  it("estimate_label_with_kv", () => {
    expect(estimateLabel({ bytes: 6_530_612_736, kv_included: true })).toBe(
      "≈ 6,1 GiB (orientativa)",
    );
  });

  it("estimate_label_without_kv", () => {
    expect(estimateLabel({ bytes: 5_456_870_912, kv_included: false })).toBe(
      "≈ 5,1 GiB (sin caché KV)",
    );
  });
});

describe("fit", () => {
  it("fit_label_values", () => {
    expect(fitLabel("Gpu")).toBe("Cabe en GPU");
    expect(fitLabel("Ram")).toBe("Cabe en RAM");
    expect(fitLabel("NoFit")).toBe("No cabe");
    expect(fitLabel(null)).toBeNull();
  });

  it("fit_hint_badge_with_fit", () => {
    expect(fitHintBadge(HINT_8B)).toBe("≈ Cabe en GPU");
  });

  it("fit_hint_badge_without_fit", () => {
    expect(fitHintBadge({ estimate: HINT_8B.estimate, fit: null })).toBeNull();
    expect(fitHintBadge(null)).toBeNull();
  });

  it("fit_hint_title_text", () => {
    expect(fitHintTitle(HINT_8B)).toBe(
      "Orientativa: estimada para una cuantización Q4_K_M típica (≈ 6,0 GiB)",
    );
  });
});

describe("budgetLegend", () => {
  const budget = (partial: Partial<MemoryBudget>): MemoryBudget => ({
    gpu_bytes: null,
    ram_bytes: null,
    unified: false,
    usable_percent: 80,
    ...partial,
  });

  it("budget_legend_dedicated", () => {
    expect(budgetLegend(budget({ gpu_bytes: 20_605_776_691, ram_bytes: 27_487_790_694 }))).toBe(
      "Comparado con 19,2 GiB de VRAM y 25,6 GiB de RAM utilizables (80 % del total)",
    );
  });

  it("budget_legend_unified", () => {
    expect(
      budgetLegend(budget({ gpu_bytes: 13_743_895_347, ram_bytes: 13_743_895_347, unified: true })),
    ).toBe("Memoria unificada: comparado con 12,8 GiB utilizables (80 % del total)");
  });

  it("budget_legend_ram_only", () => {
    expect(budgetLegend(budget({ ram_bytes: 27_487_790_694 }))).toBe(
      "VRAM desconocida: solo se compara con la RAM (25,6 GiB utilizables, 80 % del total)",
    );
  });

  it("budget_legend_gpu_only", () => {
    expect(budgetLegend(budget({ gpu_bytes: 10_302_888_345 }))).toBe(
      "Comparado con 9,6 GiB de VRAM utilizables (80 % del total); RAM desconocida",
    );
  });

  it("budget_legend_unknown", () => {
    expect(budgetLegend(budget({}))).toBe("No se pudo detectar la memoria del equipo");
  });
});

describe("token", () => {
  const valid = `hf_${"a1B2".repeat(8).slice(0, 34)}`;

  it("token_format_valid", () => {
    expect(isValidTokenFormat(`  ${valid} `)).toBe(true);
  });

  it.each([
    ["﻿" + valid + "\u0085"],
    ["\u0085" + valid + "﻿"],
    ["  " + valid + "\n"],
  ])("trim_token_bom_y_nel", (padded) => {
    expect(trimToken(padded)).toBe(valid);
  });

  it("token_format_valid_con_bom_y_nel", () => {
    expect(isValidTokenFormat("﻿" + valid + "\u0085")).toBe(true);
  });

  it("token_format_bom_interior_invalido", () => {
    expect(isValidTokenFormat("hf_﻿" + "a".repeat(34))).toBe(false);
  });

  it("token_format_invalid", () => {
    const spaced = `hf_${"a".repeat(15)} ${"b".repeat(19)}`;
    for (const token of ["abc", "hf_abc", spaced, ""]) {
      expect(isValidTokenFormat(token)).toBe(false);
    }
  });

  it("token_status_label_cases", () => {
    expect(tokenStatusLabel({ present: false, user: null, invalid: false })).toBe("Sin token");
    expect(tokenStatusLabel({ present: true, user: "ana", invalid: false })).toBe("Conectado como ana");
    expect(tokenStatusLabel({ present: true, user: null, invalid: true })).toBe("Token no válido");
    expect(tokenStatusLabel({ present: true, user: null, invalid: false })).toBe(
      "Token guardado (sin verificar)",
    );
  });

  it("token_save_error_message_cases", () => {
    expect(tokenSaveErrorMessage({ code: "Unauthorized", message: "Acceso denegado" })).toBe("Token no válido");
    expect(tokenSaveErrorMessage({ code: "Secret", message: "Llavero" })).toBe("Llavero");
  });
});

const MODEL: ModelSummary = {
  id: "bartowski/Llama-3-8B-GGUF",
  downloads: 8_181_570,
  likes: 999,
  gated: "Open",
  last_modified: null,
  pipeline_tag: null,
  gguf: { total: null, architecture: "llama", context_length: null, has_chat_template: false, eos_token: null },
};

describe("splitRepoId", () => {
  it("split_repo_id_owner_and_name", () => {
    expect(splitRepoId("acme/model-GGUF")).toEqual({ author: "acme", name: "model-GGUF" });
  });

  it("split_repo_id_without_owner", () => {
    expect(splitRepoId("gpt2")).toEqual({ author: null, name: "gpt2" });
  });

  it("split_repo_id_extra_slashes", () => {
    expect(splitRepoId("a/b/c")).toEqual({ author: "a", name: "b/c" });
  });

  it.each(["a/", "/b", ""])("split_repo_id_empty_side", (id) => {
    expect(splitRepoId(id)).toEqual({ author: null, name: id });
  });
});

describe("resultSubtitle", () => {
  const acme = { ...MODEL, id: "acme/x" };
  const paramsOf = (total: number | null) => ({ total, architecture: "llama", context_length: null, has_chat_template: false, eos_token: null });

  it("result_subtitle_author_and_params", () => {
    expect(resultSubtitle({ ...acme, gguf: paramsOf(8_030_261_312) })).toBe("acme · 8B");
  });

  it("result_subtitle_without_params", () => {
    expect(resultSubtitle({ ...acme, gguf: null })).toBe("acme");
    expect(resultSubtitle({ ...acme, gguf: paramsOf(null) })).toBe("acme");
  });

  it("result_subtitle_without_owner_with_params", () => {
    expect(resultSubtitle({ ...MODEL, id: "gpt2", gguf: paramsOf(124_000_000) })).toBe("124M");
  });

  it("result_subtitle_empty", () => {
    expect(resultSubtitle({ ...MODEL, id: "gpt2", gguf: null })).toBe("");
  });
});

describe("fitTone", () => {
  it("fit_tone_values", () => {
    expect(fitTone("Gpu")).toBe("gpu");
    expect(fitTone("Ram")).toBe("ram");
    expect(fitTone("NoFit")).toBe("nofit");
    expect(fitTone(null)).toBeNull();
  });
});

describe("searchRowLabel", () => {
  it("search_row_label_with_fit", () => {
    const model = { ...MODEL, id: "a/gpu", downloads: 12_345, likes: 7, gated: "Open" as const };
    expect(searchRowLabel({ model, hint: HINT_8B })).toBe(
      "a/gpu, 12,3 mil descargas, 7 likes, ≈ Cabe en GPU",
    );
  });

  it("search_row_label_multimodal", () => {
    const model = { ...MODEL, id: "a/vl", downloads: 999, likes: 0, pipeline_tag: "image-text-to-text" };
    expect(searchRowLabel({ model, hint: null })).toBe("a/vl, 999 descargas, 0 likes, Multimodal");
    expect(searchRowLabel({ model: { ...model, pipeline_tag: "text-generation" }, hint: null })).not.toContain(
      "Multimodal",
    );
  });

  it("search_row_label_gated_no_hint", () => {
    const model = { ...MODEL, id: "b/closed", downloads: 999, likes: 0, gated: "Manual" as const };
    expect(searchRowLabel({ model, hint: null })).toBe("b/closed, 999 descargas, 0 likes, Restringido");
  });

  it("search_row_label_hint_without_fit", () => {
    const hint: FitHint = { estimate: HINT_8B.estimate, fit: null };
    expect(searchRowLabel({ model: MODEL, hint })).toBe(
      "bartowski/Llama-3-8B-GGUF, 8,2 M descargas, 999 likes",
    );
  });
});

const INFO: ModelInfo = {
  id: "acme/model-GGUF",
  gated: "Open",
  downloads: 10,
  likes: 1,
  gguf: { total: null, architecture: "llama", context_length: 32768, has_chat_template: false, eos_token: null },
  license: "apache-2.0",
  license_name: null,
  sha: null,
  author: "acme",
  base_model: null,
  pipeline_tag: null,
  datasets: [],
  languages: [],
  tags: [],
  params_total: null,
};

describe("detailTags", () => {
  it("detail_tags_known", () => {
    expect(detailTags(INFO)).toEqual([
      "Arquitectura llama",
      "Contexto 32.768 tokens",
      "Licencia apache-2.0",
      "10 descargas",
    ]);
  });

  it("detail_tags_unknown", () => {
    const info: ModelInfo = { ...INFO, gguf: null, license: null, downloads: 12_345 };
    expect(detailTags(info)).toEqual([
      "Arquitectura desconocida",
      "Contexto desconocido",
      "Licencia desconocida",
      "12,3 mil descargas",
    ]);
  });

  it("detail_tags_con_parametros", () => {
    const info: ModelInfo = {
      ...INFO,
      gguf: { ...INFO.gguf!, total: 27_000_000_000, architecture: "qwen35", context_length: 262_144 },
      downloads: 8_500_000,
    };
    expect(detailTags(info)).toEqual([
      "27B",
      "Arquitectura qwen35",
      "Contexto 262.144 tokens",
      "Licencia apache-2.0",
      "8,5 M descargas",
    ]);
  });

  it("detail_tags_parametros_de_safetensors_si_el_gguf_no_los_trae", () => {
    const info: ModelInfo = { ...INFO, params_total: 494_032_768 };
    expect(detailTags(info)[0]).toBe("494M");
  });
});

describe("detailTitle", () => {
  it("detail_title_con_base", () => {
    const info: ModelInfo = { ...INFO, id: "unsloth/Qwen3.8-27B-GGUF", base_model: "Qwen/Qwen3.8-27B" };
    expect(detailTitle(info)).toEqual({
      author: "Qwen",
      name: "Qwen3.8-27B",
      via: "unsloth/Qwen3.8-27B-GGUF",
    });
  });

  it("detail_title_sin_base", () => {
    const info: ModelInfo = { ...INFO, id: "unsloth/Qwen3.8-27B-GGUF", base_model: null };
    expect(detailTitle(info)).toEqual({ author: "unsloth", name: "Qwen3.8-27B-GGUF", via: null });
  });
});

describe("formatParams", () => {
  it("format_params_miles_de_millones", () => {
    expect([8_030_261_312, 70_553_706_560].map(formatParams)).toEqual(["8B", "71B"]);
  });

  it("format_params_decimal", () => {
    expect(formatParams(1_235_814_400)).toBe("1,2B");
  });

  it("format_params_millones", () => {
    expect(formatParams(494_032_768)).toBe("494M");
  });

  it("format_params_bajo_medio_millon_es_nulo", () => {
    expect([1, 499_999].map(formatParams)).toEqual([null, null]);
  });

  it("format_params_nulo", () => {
    expect([null, 0].map(formatParams)).toEqual([null, null]);
  });

  it("format_params_no_muestra_mil_millones_al_redondear", () => {
    expect(formatParams(999_600_000)).toBe("1B");
  });
});

describe("hiddenLabel y hiddenExplanation", () => {
  it("hidden_label_plural", () => {
    expect(hiddenLabel({ no_fit: 2, unknown_size: 1 })).toBe("3 ocultos");
  });

  it("hidden_label_singular", () => {
    expect(hiddenLabel({ no_fit: 1, unknown_size: 0 })).toBe("1 oculto");
  });

  it("hidden_label_cero", () => {
    expect(hiddenLabel({ no_fit: 0, unknown_size: 0 })).toBeNull();
  });

  it("hidden_explanation_sin_tamano", () => {
    const text = hiddenExplanation({ no_fit: 2, unknown_size: 3 });
    for (const part of ["Q4_K_M", "8192", "80 %", "3 no publican su tamaño"]) {
      expect(text).toContain(part);
    }
  });

  it("hidden_explanation_un_modelo_sin_tamano_en_singular", () => {
    expect(hiddenExplanation({ no_fit: 0, unknown_size: 1 })).toContain("1 no publica su tamaño");
  });

  it("hidden_explanation_solo_no_fit", () => {
    expect(hiddenExplanation({ no_fit: 2, unknown_size: 0 })).not.toContain("no publican");
  });
});

describe("emptyListMessage", () => {
  const HIDDEN = "2 ocultos";

  it("vacio_sin_ocultos_con_siguiente", () => {
    expect(emptyListMessage({ settled: true, hiddenText: null, hasNext: true })).toBe(
      "Ningún modelo de texto entre los resultados revisados",
    );
  });

  it("vacio_sin_ocultos_sin_siguiente", () => {
    expect(emptyListMessage({ settled: true, hiddenText: null, hasNext: false })).toBe("Sin resultados");
  });

  it("vacio_con_ocultos_con_siguiente", () => {
    expect(emptyListMessage({ settled: true, hiddenText: HIDDEN, hasNext: true })).toBe(
      "Ninguno de los modelos revisados cabe en tu equipo",
    );
  });

  it("vacio_con_ocultos_sin_siguiente", () => {
    expect(emptyListMessage({ settled: true, hiddenText: HIDDEN, hasNext: false })).toBe(
      "Ningún resultado cabe en tu equipo",
    );
  });

  it("vacio_no_asentado", () => {
    expect(emptyListMessage({ settled: false, hiddenText: null, hasNext: true })).toBeNull();
  });
});

describe("hardwareStrip", () => {
  const GIB = 1024 ** 3;
  const hardware = (overrides: Partial<HardwareInfo>): HardwareInfo => ({
    os: "Windows",
    arch: "X86_64",
    avx2: true,
    avx512: false,
    gpus: [],
    driver_cuda: null,
    vulkan_available: false,
    metal: false,
    ram_bytes: 32 * GIB,
    ...overrides,
  });

  it("hardware_strip_nvidia", () => {
    const gpus = [{ name: "RTX 4070", vram_mib: 12_282 }];
    expect(hardwareStrip(hardware({ gpus }))).toBe("RTX 4070 · 12,0 GiB VRAM · RAM 32,0 GiB");
  });

  it("hardware_strip_metal", () => {
    expect(hardwareStrip(hardware({ metal: true, ram_bytes: 16 * GIB }))).toBe(
      "Memoria unificada · RAM 16,0 GiB",
    );
  });

  it("hardware_strip_sin_gpu", () => {
    expect(hardwareStrip(hardware({ gpus: [] }))).toMatch(/^Sin GPU dedicada/);
  });

  it("hardware_strip_varias_gpu", () => {
    const gpus = [
      { name: "Integrada", vram_mib: 512 },
      { name: "RTX 4090", vram_mib: 24_564 },
    ];
    expect(hardwareStrip(hardware({ gpus }))).toContain("RTX 4090 · 24,0 GiB VRAM");
  });

  it("hardware_strip_sin_ram_conocida", () => {
    expect(hardwareStrip(hardware({ ram_bytes: null }))).toBe("Sin GPU dedicada");
  });
});

describe("memoryUsage", () => {
  const estimate = (bytes: number): MemoryEstimate => ({ bytes, kv_included: true });
  const budget = (overrides: Partial<MemoryBudget>): MemoryBudget => ({
    gpu_bytes: null,
    ram_bytes: null,
    unified: false,
    usable_percent: 80,
    ...overrides,
  });

  it("memory_usage_vram", () => {
    const b = budget({ gpu_bytes: 20_615_843_021, ram_bytes: 27_487_790_694 });
    expect(memoryUsage(estimate(6_530_612_736), b)).toEqual({
      percent: 32,
      label: "32 % de la VRAM utilizable",
    });
  });

  it("memory_usage_ram_only", () => {
    const b = budget({ ram_bytes: 27_487_790_694 });
    expect(memoryUsage(estimate(6_530_612_736), b)).toEqual({
      percent: 24,
      label: "24 % de la RAM utilizable",
    });
  });

  it("memory_usage_unified", () => {
    const b = budget({ gpu_bytes: 13_743_895_347, ram_bytes: 13_743_895_347, unified: true });
    expect(memoryUsage(estimate(6_530_612_736), b)).toEqual({
      percent: 48,
      label: "48 % de la memoria utilizable",
    });
  });

  it("memory_usage_unified_usa_la_gpu", () => {
    const b = budget({ gpu_bytes: 10_000, ram_bytes: 20_000, unified: true });
    expect(memoryUsage(estimate(5_000), b)).toEqual({
      percent: 50,
      label: "50 % de la memoria utilizable",
    });
  });

  it("memory_usage_unified_sin_gpu_usa_la_ram", () => {
    const b = budget({ gpu_bytes: null, ram_bytes: 20_000, unified: true });
    expect(memoryUsage(estimate(5_000), b)).toEqual({
      percent: 25,
      label: "25 % de la RAM utilizable",
    });
  });

  it("memory_usage_capped", () => {
    const b = budget({ gpu_bytes: 20_615_843_021 });
    expect(memoryUsage(estimate(52_761_967_679), b)).toEqual({
      percent: 100,
      label: "Supera la VRAM utilizable",
    });
  });

  it("memory_usage_exact_fit", () => {
    expect(memoryUsage(estimate(200), budget({ gpu_bytes: 200 }))).toEqual({
      percent: 100,
      label: "100 % de la VRAM utilizable",
    });
  });

  it("memory_usage_rounds_down_below_half", () => {
    expect(memoryUsage(estimate(1), budget({ gpu_bytes: 300 }))).toEqual({
      percent: 0,
      label: "0 % de la VRAM utilizable",
    });
  });

  it("memory_usage_rounds_half_up", () => {
    expect(memoryUsage(estimate(1), budget({ gpu_bytes: 200 }))).toEqual({
      percent: 1,
      label: "1 % de la VRAM utilizable",
    });
  });

  it("memory_usage_zero_bytes", () => {
    expect(memoryUsage(estimate(0), budget({ gpu_bytes: 200 }))).toEqual({
      percent: 0,
      label: "0 % de la VRAM utilizable",
    });
  });

  it("memory_usage_unknown_budget", () => {
    expect(memoryUsage(estimate(200), budget({}))).toBeNull();
  });

  it("memory_usage_zero_base", () => {
    expect(memoryUsage(estimate(200), budget({ gpu_bytes: 0 }))).toBeNull();
  });
});
