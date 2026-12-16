import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ModelCard from "./ModelCard.svelte";
import type { Fit, FitHint, Gated, SearchItem } from "./types";

function hintOf(fit: Fit | null): FitHint {
  return { estimate: { bytes: 6_481_006_131, kv_included: true }, fit };
}

function item(hint: FitHint | null = null, gated: Gated = "Open"): SearchItem {
  return {
    model: {
      id: "acme/model-GGUF",
      downloads: 12_345,
      likes: 7,
      gated,
      last_modified: null,
      pipeline_tag: null,
      gguf: { total: null, architecture: "llama", context_length: 32_768, has_chat_template: false, eos_token: null },
    },
    hint,
  };
}

describe("ModelCard", () => {
  it("fila_muestra_nombre_y_subtitulo", () => {
    render(ModelCard, { item: item() });

    expect(screen.getByText("model-GGUF", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("acme · llama")).toBeInTheDocument();
  });

  it("fila_muestra_contadores", () => {
    render(ModelCard, { item: item() });

    expect(screen.getByText("12,3 mil")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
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

  it("fila_punto_ram_y_nofit", () => {
    const ram = render(ModelCard, { item: item(hintOf("Ram")) });
    expect(ram.container.querySelector(".fit-dot")).toHaveClass("fit-ram");
    ram.unmount();

    const nofit = render(ModelCard, { item: item(hintOf("NoFit")) });
    expect(nofit.container.querySelector(".fit-dot")).toHaveClass("fit-nofit");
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
