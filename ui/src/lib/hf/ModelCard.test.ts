import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ModelCard from "./ModelCard.svelte";
import type { Fit, FitHint, Gated, SearchItem } from "./types";

function hintOf(fit: Fit | null): FitHint {
  return { estimate: { bytes: 6_481_006_131, kv_included: true }, fit };
}

function item(
  hint: FitHint | null = null,
  gated: Gated = "Open",
  pipelineTag: string | null = null,
  total: number | null = null,
): SearchItem {
  return {
    model: {
      id: "acme/model-GGUF",
      downloads: 12_345,
      likes: 7,
      gated,
      last_modified: null,
      pipeline_tag: pipelineTag,
      gguf: { total, architecture: "llama", context_length: 32_768, has_chat_template: false, eos_token: null },
    },
    hint,
  };
}

describe("ModelCard", () => {
  it("fila_muestra_nombre_y_subtitulo", () => {
    render(ModelCard, { item: item() });

    expect(screen.getByText("model-GGUF", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("acme")).toBeInTheDocument();
  });

  it("model_card_autor_parametros", () => {
    const base = item(null, "Open", null, 8_030_261_312);
    render(ModelCard, { item: { ...base, model: { ...base.model, id: "bartowski/Llama-GGUF" } } });

    expect(screen.getByText("bartowski · 8B")).toBeInTheDocument();
  });

  it("fila_muestra_descargas", () => {
    render(ModelCard, { item: item() });

    expect(screen.getByText("12,3 mil")).toBeInTheDocument();
  });

  it("model_card_sin_likes_visibles", () => {
    const { container } = render(ModelCard, { item: item() });

    expect(container.textContent).not.toContain("♥");
    expect(screen.getByRole("button").getAttribute("aria-label")).toContain("7 likes");
  });

  it("model_card_insignia_multimodal", () => {
    const multimodal = render(ModelCard, { item: item(null, "Open", "image-text-to-text") });
    expect(multimodal.getByText("Multimodal")).toBeInTheDocument();
    expect(multimodal.getByRole("button").getAttribute("aria-label")).toContain("Multimodal");
    multimodal.unmount();

    const text = render(ModelCard, { item: item(null, "Open", "text-generation") });
    expect(text.queryByText("Multimodal")).toBeNull();
    expect(text.getByRole("button").getAttribute("aria-label")).not.toContain("Multimodal");
  });

  it("fila_punto_gpu", () => {
    const { container } = render(ModelCard, { item: item(hintOf("Gpu")) });

    const dots = container.querySelectorAll(".fit-dot");
    expect(dots).toHaveLength(1);
    expect(dots[0]).toHaveClass("fit-gpu");
    expect(dots[0]).toHaveAttribute("aria-hidden", "true");
    expect(dots[0]).toHaveAttribute(
      "title",
      "Orientativa: estimada para una cuantización Q4_K_M típica (≈ 6,0 GiB)",
    );
  });

  it("fila_punto_ram", () => {
    const { container } = render(ModelCard, { item: item(hintOf("Ram")) });

    expect(container.querySelector(".fit-dot")).toHaveClass("fit-ram");
  });

  it("fila_sin_punto_si_no_cabe", () => {
    const { container } = render(ModelCard, { item: item(hintOf("NoFit")) });

    expect(container.querySelector(".fit-dot")).toBeNull();
  });

  it("fila_sin_pista_sin_punto", () => {
    const sinPista = render(ModelCard, { item: item(null) });
    expect(sinPista.container.querySelector(".fit-dot")).toBeNull();
    sinPista.unmount();

    const sinEncaje = render(ModelCard, { item: item(hintOf(null)) });
    expect(sinEncaje.container.querySelector(".fit-dot")).toBeNull();
  });

  it("fila_restringida", () => {
    render(ModelCard, { item: item(null, "Manual") });

    expect(screen.getByText("Restringido")).toBeInTheDocument();
    expect(screen.getByRole("button").getAttribute("aria-label")).toMatch(/, Restringido$/);
  });

  it("fila_aria_label", () => {
    render(ModelCard, { item: item(hintOf("Gpu")) });

    expect(screen.getByRole("button")).toHaveAttribute(
      "aria-label",
      "acme/model-GGUF, 12,3 mil descargas, 7 likes, ≈ Cabe en GPU",
    );
  });

  it("fila_seleccionada_aria_current", () => {
    const selected = render(ModelCard, { item: item(), selected: true });
    expect(selected.getByRole("button")).toHaveAttribute("aria-current", "true");
    selected.unmount();

    const unselected = render(ModelCard, { item: item(), selected: false });
    expect(unselected.getByRole("button")).not.toHaveAttribute("aria-current");
  });

  it("fila_click_emite_repo_id", async () => {
    const onSelect = vi.fn();
    render(ModelCard, { item: item(), onSelect });

    await fireEvent.click(screen.getByRole("button"));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("acme/model-GGUF");
  });

  it("fila_sin_style", () => {
    const { container } = render(ModelCard, { item: item(hintOf("Gpu"), "Manual"), selected: true });

    expect(container.querySelector("[style]")).toBeNull();
  });
});
