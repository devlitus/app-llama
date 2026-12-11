import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatApi } from "../lib/chat/api";
import { ChatStore } from "../lib/chat/store.svelte";
import type { ChatEvent } from "../lib/chat/types";
import { mockTauri, settle, type TauriMock } from "../lib/library/test-support";
import type { RunningServerInfo, ServerState } from "../lib/server/types";
import Chat from "./Chat.svelte";

const READY: ServerState = { Ready: { port: 8080 } };
const RUNNING: RunningServerInfo = {
  model_file: "qwen2.5-7b-instruct-q4_k_m.gguf",
  ready: true,
  ctx_size: 8192,
  temperature: 0.8,
};
const NO_SAMPLING = { temperature: null, max_tokens: null };
const START_IN_RUN = { name: "Iniciar en Ejecutar" };

afterEach(() => {
  cleanup();
  clearMocks();
});

function fakeStore() {
  const emitters: Array<(event: ChatEvent) => void> = [];
  const send = vi.fn<ChatApi["send"]>((_id, _system, _messages, _sampling, onEvent) => {
    emitters.push(onEvent);
    return Promise.resolve();
  });
  const cancel = vi.fn<ChatApi["cancel"]>(() => Promise.resolve(true));
  const frames: Array<() => void> = [];
  const store = new ChatStore({
    api: { send, cancel },
    schedule: (callback) => {
      frames.push(callback);
    },
  });
  return {
    store,
    send,
    cancel,
    emit: (index: number, event: ChatEvent) => emitters[index](event),
    runFrames: () => frames.splice(0).forEach((frame) => frame()),
  };
}

function mountChat(state: ServerState, store: ChatStore): TauriMock {
  const tauri = mockTauri({
    server_status: () => state,
    server_logs: () => ({ lines: [], dropped: 0 }),
    server_running: () => RUNNING,
  });
  render(Chat, { store });
  return tauri;
}

const textbox = () => screen.getByRole("textbox", { name: "Mensaje" });
const sendButton = () => screen.getByRole("button", { name: "Enviar" });

async function typeAndSend(text: string): Promise<void> {
  await fireEvent.input(textbox(), { target: { value: text } });
  await fireEvent.click(sendButton());
}

async function mountReady() {
  const fake = fakeStore();
  mountChat(READY, fake.store);
  await waitFor(() => expect(textbox()).toBeEnabled());
  return fake;
}

describe("Chat", () => {
  it("vista_chat_modelo_sigue_al_estado", async () => {
    const tauri = mountChat("Stopped", fakeStore().store);
    await settle();

    tauri.emit("server://status", READY);
    expect(await screen.findByText(RUNNING.model_file)).toHaveClass("chat-model-file");

    tauri.emit("server://status", "Stopped");
    expect(await screen.findByText("Sin modelo en marcha")).toBeInTheDocument();
    expect(screen.queryByText(RUNNING.model_file)).toBeNull();
    expect(tauri.callsTo("server_running")).toHaveLength(1);
  });

  it("vista_chat_alerta_de_arranque", async () => {
    mockTauri({
      server_status: () => {
        throw { code: "Internal", message: "X" };
      },
      server_logs: () => ({ lines: [], dropped: 0 }),
      server_running: () => RUNNING,
    });
    render(Chat, { store: fakeStore().store });

    const alert = await screen.findByRole("alert");
    expect(alert.tagName).toBe("P");
    expect(alert.getAttribute("class")).toBe("error-text chat-alert");
    expect(alert.textContent).toBe("X");
  });

  it("vista_chat_raiz_y_cabecera", async () => {
    await mountReady();

    const header = document.body.querySelector(".chat > section.chat-main > header.chat-header");
    expect(header?.querySelector("h1")?.textContent).toBe("Chat");
    expect(header?.querySelector("button")?.textContent).toBe("Nueva conversación");
  });

  it("vista_chat_boton_enviar_solo_icono", async () => {
    await mountReady();

    const button = sendButton();
    expect(button.textContent?.trim()).toBe("");
    expect(button.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
    expect(button).toHaveClass("button-primary");
  });

  it("vista_chat_detener_solo_icono", async () => {
    await mountReady();
    await typeAndSend("Hola");

    const stop = screen.getByRole("button", { name: "Detener" });
    expect(stop).toHaveClass("button-secondary");
    expect(stop.textContent?.trim()).toBe("");
    expect(screen.queryByRole("button", { name: "Enviar" })).toBeNull();
  });

  it("vista_chat_mensaje_con_etiqueta_oculta", async () => {
    await mountReady();

    expect(textbox()).toHaveAttribute("placeholder", "Escribe un mensaje…");
    expect(document.body.querySelector("label.visually-hidden")?.textContent).toBe("Mensaje");
  });

  it("vista_chat_sin_style", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Hola");

    emit(0, { type: "Reasoning", content: "r" });
    emit(0, { type: "Delta", content: "| a | b |\n| :--- | ---: |\n| 1 | 2 |" });
    emit(0, { type: "Error", kind: "Interrupted", message: "se cortó" });
    runFrames();
    await screen.findByText("Interrumpido");

    expect(document.body.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("vista_chat_deshabilitada_sin_servidor_listo", async () => {
    const tauri = mountChat("Stopped", fakeStore().store);
    await settle();

    expect(textbox()).toBeDisabled();
    expect(sendButton()).toBeDisabled();
    expect(screen.getByRole("button", START_IN_RUN)).toBeInTheDocument();

    tauri.emit("server://status", { Starting: { port: 8080 } });
    await settle();
    expect(textbox()).toBeDisabled();
    expect(sendButton()).toBeDisabled();
  });

  it("vista_chat_se_habilita_al_pasar_a_listo", async () => {
    const tauri = mountChat("Stopped", fakeStore().store);
    await settle();
    expect(textbox()).toBeDisabled();

    tauri.emit("server://status", READY);

    await waitFor(() => expect(textbox()).toBeEnabled());
    await waitFor(() => expect(screen.queryByRole("button", START_IN_RUN)).toBeNull());
  });

  it("vista_chat_dos_columnas", async () => {
    await mountReady();

    const children = [...(document.body.querySelector(".chat")?.children ?? [])];
    expect(children.map((child) => child.tagName)).toEqual(["SECTION", "ASIDE"]);
    expect(children[0]).toHaveAccessibleName("Conversación actual");
    expect(children[1]).toHaveAccessibleName("Inspector");
  });

  it("vista_chat_iniciar_en_ejecutar_navega", async () => {
    const onNavigate = vi.fn();
    mockTauri({ server_status: () => "Stopped", server_logs: () => ({ lines: [], dropped: 0 }) });
    render(Chat, { store: fakeStore().store, onNavigate });
    await settle();

    await fireEvent.click(screen.getByRole("button", START_IN_RUN));

    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith("run");
  });

  it("vista_chat_sin_aviso_antiguo", async () => {
    mountChat("Stopped", fakeStore().store);
    await settle();

    expect(screen.queryByText("Inicia un modelo en Ejecutar para chatear")).toBeNull();
  });

  it("vista_chat_muestra_metricas_al_terminar", async () => {
    const { emit, runFrames } = await mountReady();

    await typeAndSend("Hola");
    emit(0, { type: "Delta", content: "a" });
    emit(0, {
      type: "Done",
      finish_reason: "stop",
      timings: { prompt_n: 1000, cache_n: 200, predicted_n: 412, predicted_ms: 10842 },
    });
    runFrames();

    expect(await screen.findByText("412 tok · 38 tok/s · 10,8 s")).toBeInTheDocument();
  });

  it("vista_chat_contexto_tras_respuesta_y_nueva_conversacion", async () => {
    const { emit, runFrames } = await mountReady();
    expect(await screen.findByText("0 / 8192 tokens")).toBeInTheDocument();

    await typeAndSend("Hola");
    emit(0, { type: "Delta", content: "a" });
    emit(0, {
      type: "Done",
      finish_reason: "stop",
      timings: { prompt_n: 1000, cache_n: 200, predicted_n: 84, predicted_ms: 2000 },
    });
    runFrames();
    expect(await screen.findByText("1284 / 8192 tokens")).toBeInTheDocument();

    await fireEvent.click(screen.getByRole("button", { name: "Nueva conversación" }));

    expect(await screen.findByText("0 / 8192 tokens")).toBeInTheDocument();
  });

  it("vista_chat_muestra_texto_en_streaming", async () => {
    const { emit, runFrames } = await mountReady();

    await typeAndSend("Hola");
    emit(0, { type: "Delta", content: "**Ho**" });
    emit(0, { type: "Delta", content: "la" });
    emit(0, { type: "Done", finish_reason: null, timings: null });
    runFrames();

    const bubble = await screen.findByText("Ho");
    expect(bubble.tagName).toBe("STRONG");
    expect(bubble.parentElement?.innerHTML).toContain("<strong>Ho</strong>la");
  });

  it("vista_chat_enter_envia_shift_enter_salto", async () => {
    const { send } = await mountReady();
    await fireEvent.input(textbox(), { target: { value: "Hola" } });

    await fireEvent.keyDown(textbox(), { key: "Enter", shiftKey: true });
    expect(send).not.toHaveBeenCalled();

    await fireEvent.keyDown(textbox(), { key: "Enter" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("vista_chat_detener_llama_a_cancel", async () => {
    const { cancel } = await mountReady();
    await typeAndSend("Hola");

    await fireEvent.click(screen.getByRole("button", { name: "Detener" }));

    expect(cancel).toHaveBeenCalledWith(0);
  });

  it("vista_chat_nueva_conversacion_vacia", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Hola");
    emit(0, { type: "Delta", content: "Buenas" });
    emit(0, { type: "Done", finish_reason: null, timings: null });
    runFrames();
    await screen.findByText("Buenas");

    await fireEvent.click(screen.getByRole("button", { name: "Nueva conversación" }));

    expect(screen.queryByText("Hola")).not.toBeInTheDocument();
    expect(screen.queryByText("Buenas")).not.toBeInTheDocument();
  });

  it("vista_chat_muestra_error_y_rehabilita", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Hola");

    emit(0, { type: "Delta", content: "Par" });
    emit(0, { type: "Error", kind: "Interrupted", message: "se cortó" });
    runFrames();

    expect(await screen.findByText("Interrumpido")).toBeInTheDocument();
    expect(textbox()).toBeEnabled();
  });

  it("vista_chat_enter_de_ime_no_envia", async () => {
    const { send } = await mountReady();
    await fireEvent.input(textbox(), { target: { value: "Hola" } });

    await fireEvent.keyDown(textbox(), { key: "Enter", keyCode: 229 });

    expect(send).not.toHaveBeenCalled();
  });

  it("vista_chat_enviar_deshabilitado_sin_texto", async () => {
    await mountReady();

    await fireEvent.input(textbox(), { target: { value: "" } });
    expect(sendButton()).toBeDisabled();

    await fireEvent.input(textbox(), { target: { value: "   " } });
    expect(sendButton()).toBeDisabled();
  });

  it("vista_chat_enter_mientras_genera_no_envia", async () => {
    const { send } = await mountReady();
    await typeAndSend("Hola");
    await fireEvent.input(textbox(), { target: { value: "otra" } });

    await fireEvent.keyDown(textbox(), { key: "Enter" });

    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Detener" })).toBeInTheDocument();
    expect(textbox()).toHaveValue("otra");
  });

  it("vista_chat_interrumpido_muestra_el_motivo", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Hola");

    emit(0, { type: "Delta", content: "Par" });
    emit(0, { type: "Error", kind: "Server", message: "<i>X</i>" });
    runFrames();

    expect(await screen.findByText("Interrumpido")).toBeInTheDocument();
    expect(screen.getByText("Error: <i>X</i>")).toBeInTheDocument();
  });

  it("vista_chat_muestra_el_error_como_texto_plano", async () => {
    const { emit } = await mountReady();
    await typeAndSend("Hola");

    emit(0, { type: "Error", kind: "Http", message: "<b>cuerpo</b> **crudo**" });

    expect(await screen.findByText("Error: <b>cuerpo</b> **crudo**")).toBeInTheDocument();
  });

  it("vista_chat_razonamiento_plegado", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Hola");

    emit(0, { type: "Reasoning", content: "pienso" });
    emit(0, { type: "Delta", content: "a" });
    runFrames();

    const reasoning = (await screen.findByText("pienso")).closest("details");
    expect(reasoning).not.toBeNull();
    expect(reasoning).not.toHaveAttribute("open");
  });

  it("vista_chat_clic_en_enlace_no_navega", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Hola");
    emit(0, { type: "Delta", content: "[x](https://e.com)" });
    runFrames();
    const link = await screen.findByRole("link", { name: "x" });

    const notPrevented = await fireEvent.click(link);

    expect(notPrevented).toBe(false);
  });

  it("vista_chat_conserva_historial_al_volver", async () => {
    const fake = await mountReady();
    await typeAndSend("Hola");
    expect(screen.getByText("Hola")).toBeInTheDocument();

    cleanup();
    clearMocks();
    mountChat(READY, fake.store);

    expect(screen.getByText("Hola")).toBeInTheDocument();
  });

  it("vista_chat_conserva_historial_con_el_servidor_parado", async () => {
    const fake = await mountReady();
    await typeAndSend("Hola");

    cleanup();
    clearMocks();
    mountChat("Stopped", fake.store);

    expect(screen.getByText("Hola")).toBeInTheDocument();
    expect(textbox()).toBeDisabled();
  });

  it("vista_chat_para_el_server_store_al_desmontar", async () => {
    const tauri = mountChat(READY, fakeStore().store);
    await settle();
    expect(tauri.activeListeners("server://status")).toBe(1);

    cleanup();

    expect(tauri.activeListeners("server://status")).toBe(0);
  });

  it("vista_chat_envia_el_prompt_de_sistema", async () => {
    const { send } = await mountReady();
    await fireEvent.input(screen.getByLabelText("Prompt de sistema"), { target: { value: "Sé breve" } });

    await typeAndSend("Hola");

    expect(send).toHaveBeenCalledWith(0, "Sé breve", [{ role: "user", content: "Hola" }], NO_SAMPLING, expect.any(Function));
  });

  it("vista_chat_envia_el_muestreo_del_inspector", async () => {
    const { send } = await mountReady();
    await fireEvent.input(screen.getByLabelText(/Temperatura/), { target: { value: "0.7" } });
    await fireEvent.input(screen.getByLabelText(/Máx\. tokens/), { target: { value: "1024" } });

    await typeAndSend("Hola");

    expect(send).toHaveBeenCalledWith(
      0,
      "",
      [{ role: "user", content: "Hola" }],
      { temperature: 0.7, max_tokens: 1024 },
      expect.any(Function),
    );
  });

  const retryButtons = () => screen.queryAllByRole("button", { name: "Reintentar" });

  it("vista_chat_reintentar_tras_error", async () => {
    const { send, emit } = await mountReady();
    await typeAndSend("Hola");
    emit(0, { type: "Error", kind: "Server", message: "X" });

    await fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));

    expect(send).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Error: X")).toBeNull();
    expect(screen.getByRole("button", { name: "Detener" })).toBeInTheDocument();
  });

  it("vista_chat_reintentar_solo_en_el_ultimo", async () => {
    const { emit, runFrames } = await mountReady();
    await typeAndSend("Uno");
    emit(0, { type: "Error", kind: "Server", message: "X" });
    await typeAndSend("Dos");
    emit(1, { type: "Delta", content: "ok" });
    emit(1, { type: "Done", finish_reason: "stop", timings: null });
    runFrames();
    await screen.findByText("ok");
    expect(retryButtons()).toHaveLength(0);

    await typeAndSend("Tres");
    emit(2, { type: "Error", kind: "Server", message: "Y" });

    await screen.findByText("Error: Y");
    expect(retryButtons()).toHaveLength(1);
  });

  it("vista_chat_reintentar_deshabilitado_sin_servidor", async () => {
    const fake = fakeStore();
    const tauri = mountChat(READY, fake.store);
    await waitFor(() => expect(textbox()).toBeEnabled());
    await typeAndSend("Hola");
    fake.emit(0, { type: "Error", kind: "Server", message: "X" });
    await screen.findByText("Error: X");

    tauri.emit("server://status", "Stopped");

    await waitFor(() => expect(screen.getByRole("button", { name: "Reintentar" })).toBeDisabled());
  });
});
