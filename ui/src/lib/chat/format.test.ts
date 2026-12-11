import { describe, expect, it } from "vitest";
import {
  contextView,
  formatMetrics,
  maxTokensFromSlider,
  maxTokensLabel,
  sliderFromMaxTokens,
  formatTemperature,
  temperatureLabel,
} from "./format";
import type { Timings } from "./types";

const timings = (overrides: Partial<Timings>): Timings => ({
  prompt_n: 1000,
  cache_n: 200,
  predicted_n: 412,
  predicted_ms: 10842,
  ...overrides,
});

describe("formatMetrics", () => {
  it("formato_metricas_completo", () => {
    expect(formatMetrics(timings({}))).toBe("412 tok · 38 tok/s · 10,8 s");
  });

  it("formato_metricas_velocidad_baja", () => {
    expect(formatMetrics(timings({ predicted_n: 12, predicted_ms: 5000 }))).toBe("12 tok · 2,4 tok/s · 5,0 s");
  });

  it("formato_metricas_umbral_de_diez", () => {
    expect(formatMetrics(timings({ predicted_n: 997, predicted_ms: 100000 }))).toBe(
      "997 tok · 10 tok/s · 100,0 s",
    );
  });

  it("formato_metricas_bajo_el_umbral", () => {
    expect(formatMetrics(timings({ predicted_n: 994, predicted_ms: 100000 }))).toBe(
      "994 tok · 9,9 tok/s · 100,0 s",
    );
  });

  it("formato_metricas_sin_duracion", () => {
    expect(formatMetrics(timings({ predicted_n: 412, predicted_ms: 0 }))).toBe("412 tok");
  });

  it("formato_metricas_miles", () => {
    expect(formatMetrics(timings({ predicted_n: 12345, predicted_ms: 100000 }))).toBe(
      "12.345 tok · 123 tok/s · 100,0 s",
    );
  });
});

describe("contextView", () => {
  it("contexto_sin_modelo", () => {
    expect(contextView(1284, null)).toEqual({ text: "Sin datos", percent: null });
  });

  it("contexto_formato", () => {
    expect(contextView(1284, 8192)).toEqual({
      text: "1284 / 8192 tokens",
      percent: 16,
      percentLabel: "16 %",
      value: 1284,
      max: 8192,
      warn: false,
    });
  });

  it("contexto_sin_uso", () => {
    expect(contextView(null, 8192)).toMatchObject({ text: "0 / 8192 tokens", percentLabel: "0 %", value: 0 });
  });

  it("contexto_aviso_desde_80", () => {
    expect(contextView(6512, 8192)).toMatchObject({ percent: 79, warn: false });
    expect(contextView(6513, 8192)).toMatchObject({ percent: 80, warn: true });
  });

  it("contexto_satura_en_100", () => {
    expect(contextView(9000, 8192)).toMatchObject({
      text: "9000 / 8192 tokens",
      percentLabel: "100 %",
      value: 8192,
      warn: true,
    });
  });

  it("contexto_miles", () => {
    expect(contextView(12345, 131072)).toMatchObject({ text: "12.345 / 131.072 tokens", percentLabel: "9 %" });
  });
});

describe("muestreo", () => {
  it("deslizador_max_tokens", () => {
    expect(maxTokensFromSlider(4160)).toBeNull();
    expect(maxTokensFromSlider(1024)).toBe(1024);
    expect(sliderFromMaxTokens(null)).toBe(4160);
    expect(sliderFromMaxTokens(1024)).toBe(1024);
  });

  it("etiqueta_max_tokens", () => {
    expect(maxTokensLabel(null)).toBe("Sin límite");
    expect(maxTokensLabel(1024)).toBe("1024");
  });

  it.each([
    [0.7, 0.8, "0,7"],
    [null, 0.8, "0,8 (perfil)"],
    [null, null, "Perfil"],
    [null, 0.75, "0,75 (perfil)"],
    [0.75, 0.8, "0,75"],
  ])("etiqueta_temperatura %#", (override, profile, expected) => {
    expect(temperatureLabel(override, profile)).toBe(expected);
  });

  it.each([
    [0.8, "0,8"],
    [0.75, "0,75"],
    [1, "1,0"],
    [0, "0,0"],
  ])("formato_temperatura %#", (value, expected) => {
    expect(formatTemperature(value)).toBe(expected);
  });
});
