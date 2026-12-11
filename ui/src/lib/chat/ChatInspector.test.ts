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
  const callbacks = {
    onSystemPromptInput: vi.fn(),
    onGoRun: vi.fn(),
    onTemperature: vi.fn(),
    onMaxTokens: vi.fn(),
    onResetSampling: vi.fn(),
  };
  const view = render(ChatInspector, { serverState, model: null, systemPrompt: "", contextUsed: null, temperature: null, maxTokens: null, ...callbacks, ...overrides });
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

  it("inspector_titulos_sin_mayusculas_en_el_dom", () => {
    const { container } = renderInspector(READY, { model: MODEL });

    const sections = container.querySelectorAll("aside > section");
    expect(sections).toHaveLength(4);
    const titles = [...sections].map((section) => section.querySelector(".inspector-title")?.textContent);
    expect(titles).toEqual(["Modelo", "Contexto", "Prompt de sistema", "Muestreo"]);
  });

  it("inspector_iniciar_en_ejecutar_navega", async () => {
    const { onGoRun } = renderInspector("Stopped");

    await fireEvent.click(screen.getByRole("button", { name: "Iniciar en Ejecutar" }));

    expect(onGoRun).toHaveBeenCalledTimes(1);
  });

  it.each<[ServerState]>([
    ["Stopped"],
    [{ Starting: { port: 8080 } }],
    ["Stopping"],
    [{ Error: { kind: "Exited", message: "x", suggested_port: null } }],
  ])("inspector_iniciar_en_ejecutar_sin_listo %#", (state) => {
    renderInspector(state);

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
    expect(container.querySelectorAll(".sampling-value")).toHaveLength(2);
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("inspector_deslizadores", () => {
    const { container } = renderInspector(READY, { model: MODEL });

    const temperature = screen.getByLabelText(/Temperatura/);
    expect(temperature).toHaveAttribute("type", "range");
    expect(temperature).toHaveAttribute("min", "0");
    expect(temperature).toHaveAttribute("max", "2");
    expect(temperature).toHaveAttribute("step", "0.05");
    expect(temperature).toHaveValue("0.8");
    const maxTokens = screen.getByLabelText(/Máx\. tokens/);
    expect(maxTokens).toHaveAttribute("min", "64");
    expect(maxTokens).toHaveAttribute("max", "4160");
    expect(maxTokens).toHaveAttribute("step", "64");
    expect(maxTokens).toHaveValue("4160");
    expect(maxTokens).toHaveAttribute("aria-valuetext", "Sin límite");
    const values = [...container.querySelectorAll("span.sampling-value")].map((node) => node.textContent);
    expect(values).toEqual(["0,8 (perfil)", "Sin límite"]);
  });

  it("inspector_mover_deslizadores", async () => {
    const { onTemperature, onMaxTokens } = renderInspector(READY, { model: MODEL });

    await fireEvent.input(screen.getByLabelText(/Temperatura/), { target: { value: "0.7" } });
    await fireEvent.input(screen.getByLabelText(/Máx\. tokens/), { target: { value: "1024" } });

    expect(onTemperature).toHaveBeenCalledTimes(1);
    expect(onTemperature).toHaveBeenCalledWith(0.7);
    expect(onMaxTokens).toHaveBeenCalledTimes(1);
    expect(onMaxTokens).toHaveBeenCalledWith(1024);
  });

  it("inspector_max_tokens_al_final_es_sin_limite", async () => {
    const { onMaxTokens } = renderInspector(READY, { model: MODEL, maxTokens: 1024 });

    await fireEvent.input(screen.getByLabelText(/Máx\. tokens/), { target: { value: "4160" } });

    expect(onMaxTokens).toHaveBeenCalledWith(null);
  });

  it("inspector_restablecer_solo_con_sobrescritura", async () => {
    renderInspector(READY, { model: MODEL });
    expect(screen.queryByRole("button", { name: "Restablecer" })).toBeNull();
    cleanup();

    const { onResetSampling } = renderInspector(READY, { model: MODEL, temperature: 0.7 });
    await fireEvent.click(screen.getByRole("button", { name: "Restablecer" }));

    expect(onResetSampling).toHaveBeenCalledTimes(1);
  });

  it("inspector_restablecer_con_solo_max_tokens", () => {
    renderInspector(READY, { model: MODEL, maxTokens: 1024, temperature: null });

    expect(screen.getByRole("button", { name: "Restablecer" })).toBeInTheDocument();
  });

  it("inspector_temperatura_del_perfil_con_dos_decimales", () => {
    const { container } = renderInspector(READY, { model: { ...MODEL, temperature: 0.75 } });

    expect(screen.getByRole("slider", { name: "Temperatura" })).toHaveValue("0.75");
    expect(container.querySelector("span.sampling-value")?.textContent).toBe("0,75 (perfil)");
  });

  it("inspector_nombres_accesibles_estables", () => {
    renderInspector(READY, { model: { ...MODEL, temperature: null } });
    expect(screen.getByRole("slider", { name: "Temperatura" })).toHaveAttribute("aria-valuetext", "0,8");
    expect(screen.getByRole("slider", { name: "Máx. tokens" })).toBeInTheDocument();
    cleanup();

    renderInspector(READY, { model: MODEL, temperature: 0.75, maxTokens: 1024 });
    expect(screen.getByRole("slider", { name: "Temperatura" })).toHaveAttribute("aria-valuetext", "0,75");
    expect(screen.getByRole("slider", { name: "Máx. tokens" })).toBeInTheDocument();
  });

  it("inspector_temperatura_sin_servidor", () => {
    const { container } = renderInspector("Stopped");

    expect(screen.getByLabelText(/Temperatura/)).toHaveValue("0.8");
    expect(container.querySelector("span.sampling-value")?.textContent).toBe("Perfil");
  });
});
