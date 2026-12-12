import { describe, expect, it } from "vitest";
import type { FitHint, MemoryBudget, MemoryEstimate, ModelInfo, ModelSummary } from "./types";
import {
  budgetLegend,
  detailTags,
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
  gguf: { total: null, architecture: "llama", context_length: null },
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
  const archOf = (architecture: string) => ({ total: null, architecture, context_length: null });

  it("result_subtitle_author_and_arch", () => {
    expect(resultSubtitle({ ...acme, gguf: archOf("llama") })).toBe("acme · llama");
  });

  it("result_subtitle_without_arch", () => {
    expect(resultSubtitle({ ...acme, gguf: null })).toBe("acme");
  });

  it("result_subtitle_without_owner_with_arch", () => {
    expect(resultSubtitle({ ...MODEL, id: "gpt2", gguf: archOf("gpt2") })).toBe("gpt2");
  });

  it("result_subtitle_empty", () => {
    expect(resultSubtitle({ ...MODEL, id: "gpt2", gguf: null })).toBe("");
    expect(resultSubtitle({ ...MODEL, id: "gpt2", gguf: archOf("") })).toBe("");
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
  gguf: { total: null, architecture: "llama", context_length: 32768 },
  license: "apache-2.0",
  sha: null,
};

describe("detailTags", () => {
  it("detail_tags_known", () => {
    expect(detailTags(INFO)).toEqual([
      "Arquitectura llama",
      "Contexto 32768 tokens",
      "Licencia apache-2.0",
      "10 descargas",
      "1 likes",
    ]);
  });

  it("detail_tags_unknown", () => {
    const info: ModelInfo = { ...INFO, gguf: null, license: null, downloads: 12_345, likes: 0 };
    expect(detailTags(info)).toEqual([
      "Arquitectura desconocida",
      "Contexto desconocido",
      "Licencia desconocida",
      "12,3 mil descargas",
      "0 likes",
    ]);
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
