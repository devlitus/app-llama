import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LibraryEntry } from "../library/types";
import RunBar from "./RunBar.svelte";
import type { ServerState } from "./types";
import { statusView } from "./view-model";

afterEach(cleanup);

const MODEL_ID = "C:\\models\\mistral-7b-Q4_K_M.gguf";
const ENDPOINT = "http://127.0.0.1:8080/v1";

function entry(id: string, displayName: string): LibraryEntry {
  return {
    id,
    display_name: displayName,
    origin: "Local",
    files: [id],
    total_bytes: 4_402_341_478,
    shards: 1,
    summary: null,
    status: "Ready",
  };
}

function renderBar(overrides: Record<string, unknown> = {}) {
  const callbacks = { onSelectModel: vi.fn(), onStart: vi.fn(), onStop: vi.fn() };
  const state: ServerState = { Ready: { port: 8080 } };
  render(RunBar, {
    title: "Ejecutar",
    models: [entry(MODEL_ID, "mistral-7b-Q4_K_M")],
    modelId: MODEL_ID,
    view: statusView(state),
    endpoint: ENDPOINT,
    canStart: true,
    canStop: true,
    modelLocked: false,
    ...callbacks,
    ...overrides,
  });
  return callbacks;
}

const header = () => screen.getByRole("banner");

function precedes(first: HTMLElement, second: HTMLElement): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("RunBar", () => {
  it("barra_en_orden", () => {
    renderBar();
    const bar = within(header());
    const sequence = [
      bar.getByRole("heading", { name: "Ejecutar" }),
      bar.getByLabelText("Modelo"),
      bar.getByRole("status"),
      bar.getByLabelText("Endpoint"),
      bar.getByRole("button", { name: "Iniciar" }),
      bar.getByRole("button", { name: "Parar" }),
    ];

    for (let index = 1; index < sequence.length; index += 1) {
      expect(precedes(sequence[index - 1], sequence[index])).toBe(true);
    }
    expect(bar.getByRole("status")).toHaveTextContent("Listo");
    expect(bar.getByRole("status")).toHaveClass("run-status-success");
  });

  it("barra_sin_endpoint", () => {
    renderBar({ endpoint: null });

    expect(screen.queryByLabelText("Endpoint")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar" })).not.toBeInTheDocument();
  });

  it("barra_opciones_del_selector", () => {
    renderBar({ models: [entry(MODEL_ID, "mistral"), entry("otro", "llama")] });

    const options = within(screen.getByLabelText("Modelo")).getAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual(["Elige un modelo", "mistral", "llama"]);
  });

  it("barra_elegir_modelo", async () => {
    const { onSelectModel } = renderBar({ modelId: "" });

    await fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: MODEL_ID } });

    expect(onSelectModel).toHaveBeenCalledTimes(1);
    expect(onSelectModel).toHaveBeenCalledWith(MODEL_ID);
  });

  it.each([
    [true, true],
    [false, false],
  ])("barra_selector_bloqueado_%s", (modelLocked, disabled) => {
    renderBar({ modelLocked });

    expect(screen.getByLabelText("Modelo").hasAttribute("disabled")).toBe(disabled);
  });

  it("barra_botones_segun_props", async () => {
    const { onStart, onStop } = renderBar({ canStart: false, canStop: true });

    expect(screen.getByRole("button", { name: "Iniciar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Parar" })).toBeEnabled();
    await fireEvent.click(screen.getByRole("button", { name: "Parar" }));

    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("barra_iniciar", async () => {
    const { onStart } = renderBar({ canStart: true });

    await fireEvent.click(screen.getByRole("button", { name: "Iniciar" }));

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("barra_clases_de_boton", () => {
    renderBar();

    expect(screen.getByRole("button", { name: "Iniciar" })).toHaveClass("button-primary");
    expect(screen.getByRole("button", { name: "Parar" })).toHaveClass("button-secondary");
  });

  it.each<[string, ServerState, string, string]>([
    ["detenido", "Stopped", "Detenido", "run-status-neutral"],
    ["cargando", { Starting: { port: 8080 } }, "Cargando", "run-status-busy"],
    ["parando", "Stopping", "Parando", "run-status-busy"],
    ["error", { Error: { kind: "Exited", message: "x", suggested_port: null } }, "Error", "run-status-error"],
  ])("barra_tono_por_estado_%s", (_name, state, label, tone) => {
    renderBar({ view: statusView(state), endpoint: null });

    expect(screen.getByRole("status")).toHaveTextContent(label);
    expect(screen.getByRole("status")).toHaveClass(tone);
  });

  it("barra_sin_style", () => {
    const { container } = render(RunBar, {
      title: "Ejecutar",
      models: [],
      modelId: "",
      view: statusView({ Ready: { port: 8080 } }),
      endpoint: ENDPOINT,
      canStart: true,
      canStop: true,
      modelLocked: false,
      onSelectModel: vi.fn(),
      onStart: vi.fn(),
      onStop: vi.fn(),
    });

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
