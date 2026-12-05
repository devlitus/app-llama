import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerState } from "../server/types";
import ChatInspector from "./ChatInspector.svelte";

afterEach(cleanup);

const READY: ServerState = { Ready: { port: 8080 } };

function renderInspector(serverState: ServerState, overrides: Record<string, unknown> = {}) {
  const callbacks = { onSystemPromptInput: vi.fn(), onGoRun: vi.fn() };
  const view = render(ChatInspector, { serverState, systemPrompt: "", ...callbacks, ...overrides });
  return { ...callbacks, container: view.container };
}

describe("ChatInspector", () => {
  it.each<[ServerState, string, string]>([
    ["Stopped", "Detenido", "chat-status-neutral"],
    [{ Starting: { port: 8080 } }, "Cargando", "chat-status-busy"],
    [READY, "Listo", "chat-status-success"],
    ["Stopping", "Parando", "chat-status-busy"],
    [{ Error: { kind: "Exited", message: "x", suggested_port: null } }, "Error", "chat-status-error"],
  ])("inspector_estado_del_servidor %#", (state, label, tone) => {
    renderInspector(state);

    const status = screen.getByRole("status");
    expect(status.textContent).toBe(label);
    expect(status).toHaveClass(tone);
  });

  it("inspector_iniciar_en_ejecutar_navega", async () => {
    const { onGoRun } = renderInspector("Stopped");

    await fireEvent.click(screen.getByRole("button", { name: "Iniciar en Ejecutar" }));

    expect(onGoRun).toHaveBeenCalledTimes(1);
  });

  it("inspector_iniciar_en_ejecutar_con_carga", () => {
    renderInspector({ Starting: { port: 8080 } });

    expect(screen.getByRole("button", { name: "Iniciar en Ejecutar" })).toBeInTheDocument();
  });

  it("inspector_sin_iniciar_con_servidor_listo", () => {
    renderInspector(READY);

    expect(screen.queryByRole("button", { name: "Iniciar en Ejecutar" })).toBeNull();
  });

  it("inspector_sin_modelo_en_marcha", () => {
    renderInspector("Stopped");

    expect(screen.getByText("Sin modelo en marcha")).toHaveClass("empty-state");
  });

  it("prompt_de_sistema_siempre_visible", () => {
    renderInspector(READY, { systemPrompt: "S" });

    const textarea = screen.getByLabelText("Prompt de sistema");
    expect(textarea.tagName).toBe("TEXTAREA");
    expect(textarea).toHaveValue("S");
    expect(textarea.closest("details")).toBeNull();
  });

  it("prompt_de_sistema_notifica", async () => {
    const { onSystemPromptInput } = renderInspector(READY);

    await fireEvent.input(screen.getByLabelText("Prompt de sistema"), { target: { value: "Sé breve" } });

    expect(onSystemPromptInput).toHaveBeenCalledWith("Sé breve");
  });

  it("inspector_sin_style", () => {
    const { container } = renderInspector(READY);

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
