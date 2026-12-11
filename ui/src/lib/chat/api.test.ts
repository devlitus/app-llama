import { describe, expect, it, vi } from "vitest";
import { createChatApi, type ChatChannel } from "./api";
import type { ChatEvent, ChatMessage, SamplingOverride } from "./types";

function setup(invoke = vi.fn().mockResolvedValue(undefined)) {
  const channel: ChatChannel = { onmessage: () => {} };
  const api = createChatApi({ invoke, createChannel: () => channel });
  return { api, invoke, channel };
}

const messages: ChatMessage[] = [{ role: "user", content: "Hola" }];
const sampling: SamplingOverride = { temperature: 0.7, max_tokens: null };

describe("createChatApi", () => {
  it("api_envio_invoca_chat_send_con_argumentos", async () => {
    const { api, invoke, channel } = setup();
    await api.send(0, "S", messages, sampling, () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
    const [command, args] = invoke.mock.calls[0];
    expect(command).toBe("chat_send");
    expect(args).toEqual({ requestId: 0, systemPrompt: "S", messages, sampling, onEvent: channel });
    expect(args.onEvent).toBe(channel);
  });

  it("api_reenvia_mensajes_del_canal", async () => {
    const { api, channel } = setup();
    const onEvent = vi.fn();
    await api.send(0, "S", messages, sampling, onEvent);
    const event: ChatEvent = { type: "Delta", content: "Ho" };
    channel.onmessage(event);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith(event);
  });

  it("api_rechazo_de_invoke_es_evento_error", async () => {
    const invoke = vi
      .fn()
      .mockRejectedValue({ code: "NotReady", message: "El servidor no está listo" });
    const { api } = setup(invoke);
    const onEvent = vi.fn();
    await api.send(0, "S", messages, sampling, onEvent);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0][0]).toEqual({
      type: "Error",
      kind: "NotReady",
      message: "El servidor no está listo",
    });
  });

  it("api_rechazo_desconocido_es_evento_error_ipc", async () => {
    const { api } = setup(vi.fn().mockRejectedValue(new Error("x")));
    const onEvent = vi.fn();
    await api.send(0, "S", messages, sampling, onEvent);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0][0]).toEqual({
      type: "Error",
      kind: "Ipc",
      message: "Ha ocurrido un error inesperado.",
    });
  });

  it("api_codigo_desconocido_es_ipc", async () => {
    const { api } = setup(vi.fn().mockRejectedValue({ code: "Nuevo", message: "m" }));
    const onEvent = vi.fn();
    await api.send(0, "S", messages, sampling, onEvent);
    expect(onEvent.mock.calls[0][0]).toEqual({ type: "Error", kind: "Ipc", message: "m" });
  });

  it("api_cancel_valor_no_booleano_es_false", async () => {
    const { api } = setup(vi.fn().mockResolvedValue("x"));
    await expect(api.cancel(3)).resolves.toBe(false);
  });

  it("api_cancel_invoca_chat_cancel", async () => {
    const { api, invoke } = setup(vi.fn().mockResolvedValue(true));
    await expect(api.cancel(3)).resolves.toBe(true);
    expect(invoke).toHaveBeenCalledWith("chat_cancel", { requestId: 3 });
  });

  it("api_cancel_propaga_el_rechazo", async () => {
    const ipcError = { code: "X", message: "fallo" };
    const { api } = setup(vi.fn().mockRejectedValue(ipcError));
    await expect(api.cancel(3)).rejects.toBe(ipcError);
  });
});
