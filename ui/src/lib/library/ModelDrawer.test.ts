import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ModelDrawer from "./ModelDrawer.svelte";
import { entryFixture } from "./test-support";

afterEach(cleanup);

function renderDrawer() {
  const onClose = vi.fn();
  const view = render(ModelDrawer, { entry: entryFixture(), onClose });
  return { ...view, onClose };
}

describe("ModelDrawer", () => {
  it("panel_es_dialogo_con_titulo", () => {
    renderDrawer();
    const dialog = screen.getByRole("dialog", { name: "mistral-7b-Q4_K_M" });
    expect(dialog.textContent).toContain("Mistral 7B Instruct");
  });

  it("panel_enfoca_cerrar_al_abrir", () => {
    renderDrawer();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cerrar detalle" }));
  });

  it("panel_cerrar_con_boton", async () => {
    const { onClose } = renderDrawer();
    await fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("panel_cerrar_con_escape", async () => {
    const { onClose } = renderDrawer();
    await fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("panel_otra_tecla_no_cierra", async () => {
    const { onClose } = renderDrawer();
    await fireEvent.keyDown(window, { key: "Enter" });
    await fireEvent.keyDown(window, { key: "a" });
    expect(onClose).toHaveBeenCalledTimes(0);
  });

  it("panel_cerrar_con_velo", async () => {
    const { container, onClose } = renderDrawer();
    const scrim = container.querySelector(".drawer-scrim");
    expect(scrim?.getAttribute("aria-hidden")).toBe("true");
    await fireEvent.click(scrim as Element);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("panel_desmontado_no_escucha", async () => {
    const { unmount, onClose } = renderDrawer();
    unmount();
    await fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(0);
  });

  it("panel_icono_oculto", () => {
    const { container } = renderDrawer();
    const icons = [...container.querySelectorAll("svg")];
    expect(icons.map((icon) => icon.getAttribute("aria-hidden"))).toEqual(["true"]);
  });

  it("panel_sin_style", () => {
    const { container } = renderDrawer();
    expect(container.querySelector("[style]")).toBeNull();
  });
});
