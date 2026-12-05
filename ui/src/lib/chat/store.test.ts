import { describe, expect, it, vi } from "vitest";
import type { ChatApi } from "./api";
import { ChatStore } from "./store.svelte";
import type { ChatEvent } from "./types";

const delta = (content: string): ChatEvent => ({ type: "Delta", content });
const done: ChatEvent = { type: "Done", finish_reason: null, timings: null };
const cancelled: ChatEvent = { type: "Cancelled" };

function setup(cancelImpl: () => Promise<boolean> = () => Promise.resolve(true)) {
  const emitters: Array<(event: ChatEvent) => void> = [];
  const send = vi.fn<ChatApi["send"]>((_id, _system, _messages, onEvent) => {
    emitters.push(onEvent);
    return Promise.resolve();
  });
  const cancel = vi.fn<ChatApi["cancel"]>(cancelImpl);
  const frames: Array<() => void> = [];
  const schedule = (callback: () => void) => {
    frames.push(callback);
  };
  const store = new ChatStore({ api: { send, cancel }, schedule });
  const emit = (index: number, event: ChatEvent) => emitters[index](event);
  const runFrames = () => frames.splice(0).forEach((frame) => frame());
  return { store, send, cancel, emit, runFrames };
}

describe("ChatStore", () => {
  it("store_chat_envia_y_acumula_deltas", () => {
    const { store, emit, runFrames } = setup();
    store.send("Hola");
    emit(0, delta("Ho"));
    emit(0, delta("la"));
    runFrames();
    emit(0, done);
    const assistant = store.state.messages[1];
    expect(assistant.content).toBe("Hola");
    expect(assistant.state).toBe("complete");
    expect(store.state.status).toBe("idle");
  });

  it("store_chat_envia_prompt_e_historial", () => {
    const { store, send, emit, runFrames } = setup();
    store.setSystemPrompt("S");
    store.send("Hola");
    expect(send).toHaveBeenNthCalledWith(
      1,
      0,
      "S",
      [{ role: "user", content: "Hola" }],
      expect.any(Function),
    );
    emit(0, delta("Buenas"));
    runFrames();
    emit(0, done);
    store.send("Otra");
    expect(send).toHaveBeenNthCalledWith(
      2,
      1,
      "S",
      [
        { role: "user", content: "Hola" },
        { role: "assistant", content: "Buenas" },
        { role: "user", content: "Otra" },
      ],
      expect.any(Function),
    );
  });

  it("store_chat_envio_mientras_genera_no_llama_a_la_api", () => {
    const { store, send } = setup();
    store.send("Hola");
    const before = store.state;
    store.send("x");
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.state).toBe(before);
  });

  it("store_chat_detener_llama_a_cancel", () => {
    const { store, cancel } = setup();
    store.send("Hola");
    store.stop();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(0);
    expect(store.state.status).toBe("generating");
  });

  it("store_chat_detener_sin_generacion_no_llama_a_cancel", () => {
    const { store, cancel } = setup();
    store.stop();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("store_chat_nueva_conversacion_cancela_la_activa", () => {
    const { store, cancel, emit, runFrames } = setup();
    store.send("Hola");
    store.newConversation();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(0);
    expect(store.state.messages).toEqual([]);
    emit(0, delta("tarde"));
    runFrames();
    expect(store.state.messages).toEqual([]);
    expect(store.state.status).toBe("idle");
  });

  it("store_chat_cancel_rechazado_no_rompe", async () => {
    const { store, emit } = setup(() => Promise.reject(new Error("ipc")));
    store.send("Hola");
    store.stop();
    await Promise.resolve();
    emit(0, cancelled);
    expect(store.state.messages[1].state).toBe("stopped");
    expect(store.state.status).toBe("idle");
  });

  it("store_chat_reintentar_envia_de_nuevo", () => {
    const { store, send, emit } = setup();
    store.setSystemPrompt("S");
    store.send("Hola");
    emit(0, { type: "Error", kind: "Connect", message: "X" });
    store.retry();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(
      2,
      1,
      "S",
      [{ role: "user", content: "Hola" }],
      expect.any(Function),
    );
  });

  it("store_chat_reintentar_sin_fallo_no_envia", () => {
    const { store, send, emit } = setup();
    store.send("Hola");
    emit(0, done);
    store.retry();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
