import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RunNotices from "./RunNotices.svelte";
import type { ServerFailure } from "./view-model";

afterEach(cleanup);

const PORT_BUSY: ServerFailure = {
  kind: "PortBusy",
  message: "El puerto 8080 está ocupado",
  suggested_port: 8081,
};

function renderNotices(overrides: Record<string, unknown> = {}) {
  const callbacks = { onUsePort: vi.fn(), onGoSettings: vi.fn() };
  const view = render(RunNotices, {
    runtimeMissing: false,
    failure: null,
    suggestedPort: null,
    error: null,
    portBusy: false,
    ...callbacks,
    ...overrides,
  });
  return { ...callbacks, container: view.container };
}

describe("RunNotices", () => {
  it("sin_avisos_no_pinta_nada", () => {
    const { container } = renderNotices();

    expect(container.querySelectorAll("*")).toHaveLength(0);
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("fallo_con_puerto_sugerido", async () => {
    const { onUsePort } = renderNotices({ failure: PORT_BUSY, suggestedPort: 8081 });

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("El puerto 8080 está ocupado");
    const button = screen.getByRole("button", { name: "Usar puerto 8081" });
    expect(button).toHaveClass("button-secondary");
    await fireEvent.click(button);
    expect(onUsePort).toHaveBeenCalledTimes(1);
    expect(onUsePort).toHaveBeenCalledWith(8081);
  });

  it("fallo_sin_puerto_sugerido", () => {
    renderNotices({ failure: PORT_BUSY, suggestedPort: null });

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Usar puerto/ })).not.toBeInTheDocument();
  });

  it("puerto_ocupado_desactiva_el_boton", () => {
    renderNotices({ failure: PORT_BUSY, suggestedPort: 8081, portBusy: true });

    expect(screen.getByRole("button", { name: "Usar puerto 8081" })).toBeDisabled();
  });

  it("error_generico_y_fallo_juntos", () => {
    const failure: ServerFailure = { kind: "Exited", message: "El servidor terminó", suggested_port: null };
    renderNotices({ failure, error: "Error de acceso al disco" });

    const alerts = screen.getAllByRole("alert");
    expect(alerts.map((alert) => alert.textContent?.trim())).toEqual([
      "El servidor terminó",
      "Error de acceso al disco",
    ]);
  });

  it("solo_error_generico", () => {
    renderNotices({ error: "No hay runtime" });

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toBe("No hay runtime");
  });

  it("runtime_ausente_ofrece_ajustes", async () => {
    const { onGoSettings } = renderNotices({ runtimeMissing: true });

    expect(screen.getByText(/No hay un runtime de llama\.cpp listo\./)).toBeInTheDocument();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    await fireEvent.click(screen.getByRole("button", { name: "Ir a Ajustes" }));
    expect(onGoSettings).toHaveBeenCalledTimes(1);
  });

  it("mensaje_conserva_saltos", () => {
    const failure: ServerFailure = { kind: "Exited", message: "línea 1\nlínea 2", suggested_port: null };
    renderNotices({ failure });

    const message = screen.getByText(/línea 1/);
    expect(message.tagName).toBe("P");
    expect(message).toHaveClass("error-message");
  });

  it("avisos_sin_style", () => {
    const { container } = renderNotices({
      runtimeMissing: true,
      failure: PORT_BUSY,
      suggestedPort: 8081,
      error: "Algo falló",
    });

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
