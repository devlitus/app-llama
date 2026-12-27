import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import LibraryCard from "./LibraryCard.svelte";
import { entryFixture, summaryFixture } from "./test-support";
import type { LibraryEntry, ModelStatus } from "./types";

afterEach(cleanup);

const NAME = "mistral-7b-Q4_K_M";

function renderCard(overrides: Partial<LibraryEntry> = {}) {
  const entry = entryFixture(overrides);
  const handlers = { onSelect: vi.fn(), onReveal: vi.fn(), onDelete: vi.fn() };
  const view = render(LibraryCard, { entry, ...handlers });
  const card = view.container.querySelector("li") as HTMLLIElement;
  return { ...view, entry, card, ...handlers };
}

function chips(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".chip")].map((chip) => chip.textContent?.trim() ?? "");
}

function buttonNames(): string[] {
  return screen.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "");
}

describe("LibraryCard", () => {
  it("tarjeta_lista", () => {
    const { container } = renderCard();
    const open = screen.getByRole("button", { name: NAME });
    expect(open.closest("h2")).not.toBeNull();
    expect(open.getAttribute("aria-haspopup")).toBe("dialog");
    expect(chips(container)).toEqual(["llama · 7,2 B", "Q4_K_M"]);
    expect(container.querySelectorAll(".chip")[1].classList.contains("chip-quant")).toBe(true);
    expect(container.querySelector(".card-size")?.textContent).toBe("4,1 GiB");
    expect(container.querySelector(".card-status")).toBeNull();
    expect(buttonNames()).toEqual([NAME, `Abrir carpeta de ${NAME}`, `Borrar ${NAME}`]);
  });

  it("tarjeta_sin_resumen_sin_chips", () => {
    const { container } = renderCard({ summary: null });
    expect(container.querySelectorAll(".chip")).toHaveLength(0);
    expect(container.querySelector(".card-size")?.textContent).toBe("4,1 GiB");
  });

  it("tarjeta_sin_cuantizacion", () => {
    const { container } = renderCard({ summary: summaryFixture({ quantization: null }) });
    expect(chips(container)).toEqual(["llama · 7,2 B"]);
  });

  it("tarjeta_incompleta_avisa", () => {
    const { container, card } = renderCard({ status: { Incomplete: { missing: [2, 3] } } });
    const status = container.querySelector(".card-status");
    expect(status?.textContent?.trim()).toBe("Incompleto: faltan los shards 2 y 3");
    expect(status?.classList.contains("card-status-warning")).toBe(true);
    expect(card.classList.contains("tone-warning")).toBe(true);
  });

  it("tarjeta_invalida_avisa", () => {
    const { container, card } = renderCard({ status: { Invalid: { reason: "fichero truncado" } } });
    const status = container.querySelector(".card-status");
    expect(status?.textContent?.trim()).toBe("No válido: fichero truncado");
    expect(status?.classList.contains("card-status-danger")).toBe(true);
    expect(card.classList.contains("tone-danger")).toBe(true);
  });

  it("tarjeta_perdida_sin_abrir_carpeta", () => {
    const { container } = renderCard({ status: "Missing" });
    const status = container.querySelector(".card-status");
    expect(status?.textContent?.trim()).toBe("El fichero ya no existe");
    expect(status?.classList.contains("card-status-danger")).toBe(true);
    expect(buttonNames()).toEqual([NAME, `Borrar ${NAME}`]);
  });

  it("tarjeta_lista_sin_tono", () => {
    const { card } = renderCard();
    expect(card.classList.contains("tone-warning")).toBe(false);
    expect(card.classList.contains("tone-danger")).toBe(false);
  });

  it("tarjeta_seleccionar", async () => {
    const { onSelect, onReveal, onDelete } = renderCard();
    const open = screen.getByRole("button", { name: NAME });
    await fireEvent.click(open);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("C:\\models\\mistral-7b-Q4_K_M.gguf", open);
    expect(onReveal).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("tarjeta_acciones_delegan", async () => {
    const { entry, onSelect, onReveal, onDelete } = renderCard();
    await fireEvent.click(screen.getByRole("button", { name: `Abrir carpeta de ${NAME}` }));
    await fireEvent.click(screen.getByRole("button", { name: `Borrar ${NAME}` }));
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(onReveal).toHaveBeenCalledWith(entry.id);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith(entry);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("tarjeta_iconos_ocultos", () => {
    const cases: [ModelStatus, number][] = [
      ["Ready", 2],
      [{ Incomplete: { missing: [2] } }, 3],
    ];
    for (const [status, iconCount] of cases) {
      const { container, unmount } = renderCard({ status });
      expect(container.querySelectorAll("svg")).toHaveLength(iconCount);
      expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(iconCount);
      expect(container.querySelectorAll('svg:not([aria-hidden="true"])')).toHaveLength(0);
      expect(screen.getByRole("button", { name: `Abrir carpeta de ${NAME}` }).getAttribute("title")).toBe("Abrir carpeta");
      expect(screen.getByRole("button", { name: `Borrar ${NAME}` }).getAttribute("title")).toBe("Borrar");
      unmount();
    }
  });

  it("tarjeta_sin_style", () => {
    const { container } = renderCard({ status: { Incomplete: { missing: [2] } } });
    expect(container.querySelector("[style]")).toBeNull();
  });
});
