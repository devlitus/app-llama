import { createRawSnippet } from "svelte";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import Tabs from "./Tabs.svelte";

const TABS = [
  { id: "training", label: "Entrenamiento" },
  { id: "settings", label: "Ajustes recomendados" },
  { id: "provider", label: "Proveedor" },
];

const panel = createRawSnippet<[string]>((id) => ({
  render: () => `<p>Contenido ${id()}</p>`,
}));

function renderTabs() {
  return render(Tabs, { label: "Ficha técnica", tabs: TABS, panel });
}

function tab(name: string): HTMLElement {
  return screen.getByRole("tab", { name });
}

describe("Tabs", () => {
  it("tabs_roles", () => {
    renderTabs();
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
    expect(screen.getByRole("tablist", { name: "Ficha técnica" })).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
  });

  it("tabs_tabindex_itinerante", () => {
    renderTabs();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
  });

  it("tabs_flecha_derecha", async () => {
    renderTabs();
    tab("Entrenamiento").focus();
    await fireEvent.keyDown(tab("Entrenamiento"), { key: "ArrowRight" });
    expect(tab("Ajustes recomendados").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tab("Ajustes recomendados"));
  });

  it("tabs_vuelta_al_final", async () => {
    renderTabs();
    await fireEvent.click(tab("Proveedor"));
    await fireEvent.keyDown(tab("Proveedor"), { key: "ArrowRight" });
    expect(tab("Entrenamiento").getAttribute("aria-selected")).toBe("true");
  });

  it("tabs_flecha_izquierda_vuelta", async () => {
    renderTabs();
    await fireEvent.keyDown(tab("Entrenamiento"), { key: "ArrowLeft" });
    expect(tab("Proveedor").getAttribute("aria-selected")).toBe("true");
  });

  it("tabs_home_end", async () => {
    renderTabs();
    await fireEvent.keyDown(tab("Entrenamiento"), { key: "End" });
    expect(tab("Proveedor").getAttribute("aria-selected")).toBe("true");
    await fireEvent.keyDown(tab("Proveedor"), { key: "Home" });
    expect(tab("Entrenamiento").getAttribute("aria-selected")).toBe("true");
  });

  it("tabs_click", async () => {
    renderTabs();
    await fireEvent.click(tab("Ajustes recomendados"));
    expect(screen.getByRole("tabpanel").textContent).toContain("Contenido settings");
  });

  it("tabs_panel_enlazado", async () => {
    renderTabs();
    await fireEvent.click(tab("Ajustes recomendados"));
    const selected = tab("Ajustes recomendados");
    const tabpanel = screen.getByRole("tabpanel");
    expect(tabpanel.getAttribute("aria-labelledby")).toBe(selected.id);
    expect(selected.getAttribute("aria-controls")).toBe(tabpanel.id);
    expect(tabpanel.getAttribute("tabindex")).toBe("0");
  });

  it("tabs_aria_controls_siempre_existe", () => {
    const { container } = renderTabs();
    for (const t of screen.getAllByRole("tab")) {
      expect(container.querySelector(`[id="${t.getAttribute("aria-controls")}"]`)).not.toBeNull();
    }
  });

  it("tabs_otra_tecla_no_cambia", async () => {
    renderTabs();
    await fireEvent.keyDown(tab("Entrenamiento"), { key: "ArrowDown" });
    await fireEvent.keyDown(tab("Entrenamiento"), { key: "a" });
    expect(tab("Entrenamiento").getAttribute("aria-selected")).toBe("true");
  });

  it("tabs_ids_unicos", () => {
    renderTabs();
    renderTabs();
    const ids = [...document.body.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("tabs_sin_avisos_de_svelte", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    renderTabs();
    await Promise.resolve();
    const messages = warn.mock.calls.map((call) => String(call[0]));
    warn.mockRestore();
    expect(messages.filter((m) => m.includes("binding_property_non_reactive"))).toEqual([]);
  });
});
