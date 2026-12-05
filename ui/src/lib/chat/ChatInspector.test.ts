import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunningServerInfo, ServerState } from "../server/types";
import ChatInspector from "./ChatInspector.svelte";

afterEach(cleanup);

const READY: ServerState = { Ready: { port: 8080 } };
const MODEL: RunningServerInfo = {
  model_file: "qwen2.5-7b-instruct-q4_k_m.gguf",
  ready: true,
  ctx_size: 8192,
  temperature: 0.8,
};

function renderInspector(serverState: ServerState, overrides: Record<string, unknown> = {}) {
  const callbacks = { onSystemPromptInput: vi.fn(), onGoRun: vi.fn() };
  const view = render(ChatInspector, { serverState, model: null, systemPrompt: "", contextUsed: null, ...callbacks, ...overrides });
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

  it("inspector_muestra_el_fichero_del_modelo", () => {
    const { container } = renderInspector(READY, { model: MODEL });

    expect(container.querySelector("span.chat-model-file")?.textContent).toBe(MODEL.model_file);
    expect(screen.queryByText("Sin modelo en marcha")).toBeNull();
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

  it("inspector_contexto_con_barra", () => {
    renderInspector(READY, { model: MODEL, contextUsed: 1284 });

    expect(screen.getByText("1284 / 8192 tokens")).toBeInTheDocument();
    expect(screen.getByText("16 %")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Contexto usado" });
    expect(bar).toHaveAttribute("value", "1284");
    expect(bar).toHaveAttribute("max", "8192");
    expect(bar).not.toHaveClass("context-bar-warn");
  });

  it("inspector_contexto_aviso", () => {
    renderInspector(READY, { model: MODEL, contextUsed: 7000 });

    expect(screen.getByRole("progressbar", { name: "Contexto usado" })).toHaveClass("context-bar-warn");
  });

  it("inspector_contexto_sin_modelo", () => {
    renderInspector("Stopped");

    expect(screen.getByText("Sin datos")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("inspector_sin_style", () => {
    const { container } = renderInspector(READY, { model: MODEL, contextUsed: 7000 });

    expect(container.querySelector(".context-bar")).not.toBeNull();
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
