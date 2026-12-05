import { describe, expect, it } from "vitest";
import { formatMetrics } from "./format";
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

  it("formato_metricas_sin_duracion", () => {
    expect(formatMetrics(timings({ predicted_n: 412, predicted_ms: 0 }))).toBe("412 tok");
  });

  it("formato_metricas_miles", () => {
    expect(formatMetrics(timings({ predicted_n: 12345, predicted_ms: 100000 }))).toBe(
      "12.345 tok · 123 tok/s · 100,0 s",
    );
  });
});
