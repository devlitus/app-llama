import { describe, expect, it, vi } from "vitest";
import { createHistoryApi } from "../history/api";
import type {
  ConversationDetail,
  ConversationSummary,
  StoredMessage,
  TurnStarted,
} from "../history/types";
import type { ChatApi } from "./api";
import { ChatStore } from "./store.svelte";
import type { ChatEvent, Timings } from "./types";

const delta = (content: string): ChatEvent => ({ type: "Delta", content });
const cancelled: ChatEvent = { type: "Cancelled" };
const timings: Timings = { prompt_n: 3, cache_n: 0, predicted_n: 2, predicted_ms: 10 };
const done: ChatEvent = { type: "Done", finish_reason: "stop", timings };
const NO_SAMPLING = { temperature: null, max_tokens: null };

type Handler = (args: Record<string, unknown>) => unknown;

const summary = (id: number, title = "T", updatedAt = 1): ConversationSummary => ({
  id,
  title,
  model_file: null,
  created_at: 1,
  updated_at: updatedAt,
});

const turnStarted = (title = "T"): TurnStarted => ({
  conversation: summary(1, title),
  user_message_id: 1,
  assistant_message_id: 2,
});

const stored = (id: number, role: "user" | "assistant", content: string): StoredMessage => ({
  id,
  role,
  content,
  reasoning: "",
  state: "complete",
  error: null,
  finish_reason: null,
  timings: null,
});

const detail = (id: number, messages: StoredMessage[]): ConversationDetail => ({
  ...summary(id),
  messages,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function settle(): Promise<void> {
  for (let tick = 0; tick < 40; tick++) await Promise.resolve();
}

function setup(handlers: Record<string, Handler> = {}) {
  const emitters: Array<(event: ChatEvent) => void> = [];
  const send = vi.fn<ChatApi["send"]>((_id, _system, _messages, _sampling, onEvent) => {
    emitters.push(onEvent);
    return Promise.resolve();
  });
  const cancel = vi.fn<ChatApi["cancel"]>(() => Promise.resolve(true));
  const frames: Array<() => void> = [];
  const invoke = vi.fn(async (command: string, args: Record<string, unknown>) => {
    const handler = handlers[command];
    if (handler) return handler(args);
    return command === "history_start_turn" ? turnStarted() : undefined;
  });
  const onSaved = vi.fn();
  const store = new ChatStore({
    api: { send, cancel },
    schedule: (callback) => {
      frames.push(callback);
    },
    history: createHistoryApi({ invoke }),
    onSaved,
  });
  const emit = (index: number, event: ChatEvent) => emitters[index](event);
  const runFrames = () => frames.splice(0).forEach((frame) => frame());
  const callsTo = (command: string) =>
    invoke.mock.calls.filter(([name]) => name === command).map(([, args]) => args);
  const commands = () => invoke.mock.calls.map(([name]) => name);
  return { store, send, cancel, invoke, onSaved, emit, runFrames, callsTo, commands };
}

describe("ChatStore con historial", () => {
  it("store_historial_guarda_turno_completo", async () => {
    const { store, emit, runFrames, callsTo } = setup();
    store.send("Hola");
    emit(0, delta("Buenas"));
    runFrames();
    emit(0, done);
    runFrames();
    await settle();
    expect(callsTo("history_start_turn")).toEqual([
      { conversationId: null, userContent: "Hola" },
    ]);
    expect(callsTo("history_finish_turn")).toEqual([
      {
        assistantMessageId: 2,
        outcome: {
          content: "Buenas",
          reasoning: "",
          state: "complete",
          error: null,
          finish_reason: "stop",
          timings,
        },
      },
    ]);
  });

  it("store_historial_pone_titulo_y_avisa_a_la_lista", async () => {
    const started = turnStarted("Hola");
    const { store, onSaved } = setup({ history_start_turn: () => started });
    store.send("Hola");
    await settle();
    expect(store.state.conversation?.title).toBe("Hola");
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved.mock.calls[0][0]).toBe(started.conversation);
  });

  it("store_historial_guarda_detenido", async () => {
    const { store, emit, runFrames, callsTo } = setup();
    store.send("Hola");
    emit(0, delta("Ho"));
    runFrames();
    emit(0, cancelled);
    runFrames();
    await settle();
    const [finish] = callsTo("history_finish_turn");
    expect(finish).toMatchObject({
      outcome: { state: "stopped", content: "Ho" },
    });
  });

  it("store_historial_guarda_error", async () => {
    const { store, emit, runFrames, callsTo } = setup();
    store.send("Hola");
    emit(0, { type: "Error", kind: "Connect", message: "M" });
    runFrames();
    await settle();
    const [finish] = callsTo("history_finish_turn");
    expect(finish).toMatchObject({ outcome: { state: "error", error: "M" } });
  });

  it("store_historial_cambiar_durante_generacion_guarda_parcial", async () => {
    const { store, cancel, emit, runFrames, callsTo } = setup();
    store.send("Hola");
    emit(0, delta("Ho"));
    runFrames();
    store.newConversation();
    emit(0, cancelled);
    runFrames();
    await settle();
    expect(callsTo("history_finish_turn")).toHaveLength(1);
    expect(callsTo("history_finish_turn")[0]).toMatchObject({
      outcome: { state: "stopped", content: "Ho" },
    });
    expect(cancel).toHaveBeenCalledWith(0);
  });

  it("store_historial_reanuda_con_contexto", async () => {
    const loaded = detail(7, [
      stored(1, "user", "Primero"),
      stored(2, "assistant", "R1"),
      stored(3, "user", "Segundo"),
      stored(4, "assistant", "R2"),
    ]);
    const { store, send, callsTo } = setup({ history_open: () => loaded });
    store.setSystemPrompt("S");
    await store.open(7);
    store.send("Tercero");
    await settle();
    expect(send).toHaveBeenCalledWith(
      0,
      "S",
      [
        { role: "user", content: "Primero" },
        { role: "assistant", content: "R1" },
        { role: "user", content: "Segundo" },
        { role: "assistant", content: "R2" },
        { role: "user", content: "Tercero" },
      ],
      NO_SAMPLING,
      expect.any(Function),
    );
    expect(callsTo("history_start_turn")).toEqual([
      { conversationId: 7, userContent: "Tercero" },
    ]);
  });

  it("store_historial_abrir_rechazado_no_cambia", async () => {
    const error = { code: "HistoryNotFound", message: "M" };
    const { store } = setup({
      history_open: () => {
        throw error;
      },
    });
    const before = store.state;
    await expect(store.open(7)).rejects.toBe(error);
    expect(store.state).toBe(before);
  });

  it("store_historial_reintentar_descarta_y_reinicia", async () => {
    const { store, emit, runFrames, commands } = setup();
    store.send("Hola");
    emit(0, { type: "Error", kind: "Connect", message: "M" });
    runFrames();
    await settle();
    store.retry();
    await settle();
    expect(commands()).toEqual([
      "history_start_turn",
      "history_finish_turn",
      "history_discard_turn",
      "history_start_turn",
    ]);
  });

  it("store_historial_aviso_de_guardado", async () => {
    const { store, send, emit, runFrames, callsTo } = setup({
      history_start_turn: () => {
        throw { code: "HistoryBusy", message: "M" };
      },
    });
    store.send("Hola");
    emit(0, done);
    runFrames();
    await settle();
    expect(store.saveWarning).toBe("M");
    store.send("Otro");
    await settle();
    expect(callsTo("history_start_turn")).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("store_historial_nueva_conversacion_limpia_aviso", async () => {
    const { store } = setup({
      history_start_turn: () => {
        throw { code: "HistoryBusy", message: "M" };
      },
    });
    store.send("Hola");
    await settle();
    store.newConversation();
    expect(store.saveWarning).toBeNull();
  });

  it("store_historial_borrar_la_abierta_vacia_el_chat", async () => {
    const { store } = setup({
      history_open: () => detail(7, [stored(1, "user", "a"), stored(2, "assistant", "b")]),
    });
    await store.open(7);
    store.conversationDeleted(7);
    expect(store.state.messages).toEqual([]);
    expect(store.state.conversation).toBeNull();
  });

  it("store_historial_borrar_otra_no_cambia", async () => {
    const { store } = setup({
      history_open: () => detail(7, [stored(1, "user", "a"), stored(2, "assistant", "b")]),
    });
    await store.open(7);
    const before = store.state;
    store.conversationDeleted(8);
    expect(store.state).toBe(before);
  });

  it("store_historial_renombrar_la_abierta_cambia_el_titulo", async () => {
    const { store } = setup({ history_open: () => detail(7, []) });
    await store.open(7);
    store.conversationRenamed(summary(7, "Nuevo"));
    expect(store.state.conversation?.title).toBe("Nuevo");
  });

  it("store_historial_reintentar_una_respuesta_cargada_la_descarta", async () => {
    const loaded = detail(7, [
      { ...stored(1, "user", "Hola"), state: "complete" },
      { ...stored(2, "assistant", ""), state: "error", error: "E" },
    ]);
    const { store, callsTo } = setup({ history_open: () => loaded });
    await store.open(7);
    store.retry();
    await settle();
    expect(callsTo("history_discard_turn")).toEqual([{ assistantMessageId: 2 }]);
  });
});

describe("ChatStore.openDefault", () => {
  const list = (...items: ConversationSummary[]): Handler => () => items;

  it("store_abrir_por_defecto_abre_la_mas_reciente", async () => {
    const { store, callsTo } = setup({
      history_list: list(summary(4, "T", 1000), summary(9, "T", 3000)),
      history_open: ({ id }) => detail(id as number, []),
    });
    await store.openDefault();
    expect(callsTo("history_open")).toEqual([{ id: 9 }]);
    expect(store.state.conversation?.id).toBe(9);
  });

  it("store_abrir_por_defecto_sin_conversaciones", async () => {
    const { store, callsTo } = setup({ history_list: list() });
    const before = store.state;
    await store.openDefault();
    expect(callsTo("history_open")).toEqual([]);
    expect(store.state).toBe(before);
  });

  it("store_abrir_por_defecto_no_sustituye_la_actual", async () => {
    const { store, callsTo } = setup();
    store.send("Hola");
    await store.openDefault();
    expect(callsTo("history_list")).toEqual([]);
    expect(callsTo("history_open")).toEqual([]);
  });

  it("store_abrir_por_defecto_solo_una_vez", async () => {
    const { store, callsTo } = setup({ history_list: list() });
    await store.openDefault();
    await store.openDefault();
    expect(callsTo("history_list")).toHaveLength(1);
  });

  it("store_abrir_por_defecto_respuesta_tardia", async () => {
    const pending = deferred<ConversationSummary[]>();
    const { store, callsTo } = setup({ history_list: () => pending.promise });
    const opening = store.openDefault();
    store.send("Hola");
    pending.resolve([summary(9)]);
    await opening;
    expect(callsTo("history_open")).toEqual([]);
    expect(store.state.messages[0].content).toBe("Hola");
  });

  it("store_abrir_por_defecto_lista_rechazada", async () => {
    const { store } = setup({
      history_list: () => {
        throw { code: "HistoryUnavailable", message: "M" };
      },
    });
    const before = store.state;
    await expect(store.openDefault()).resolves.toBeUndefined();
    expect(store.state).toBe(before);
  });
});

describe("ChatStore.open con aperturas en vuelo", () => {
  const emptyDetail: Handler = ({ id }) => detail(id as number, []);

  it("store_abrir_por_defecto_apertura_tardia_no_pisa_envio", async () => {
    const pending = deferred<ConversationDetail>();
    const { store, cancel, callsTo } = setup({
      history_list: () => [summary(9)],
      history_open: () => pending.promise,
    });
    const opening = store.openDefault();
    await settle();
    store.send("Hola");
    pending.resolve(detail(9, []));
    await opening;
    await settle();
    expect(store.state.conversation?.id).not.toBe(9);
    expect(store.state.messages[0].content).toBe("Hola");
    expect(cancel).not.toHaveBeenCalled();
    expect(callsTo("history_finish_turn")).toEqual([]);
  });

  it("store_abrir_dos_veces_gana_la_ultima", async () => {
    const slow = deferred<ConversationDetail>();
    const { store } = setup({
      history_open: ({ id }) => (id === 7 ? slow.promise : detail(8, [])),
    });
    const first = store.open(7);
    const second = store.open(8);
    await second;
    slow.resolve(detail(7, []));
    await first;
    expect(store.state.conversation?.id).toBe(8);
  });

  it("store_abrir_la_abierta_no_recarga", async () => {
    const { store, cancel, callsTo } = setup({ history_open: emptyDetail });
    await store.open(7);
    await store.open(7);
    expect(callsTo("history_open")).toHaveLength(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  it("store_volver_a_la_abierta_anula_apertura_pendiente", async () => {
    const slow = deferred<ConversationDetail>();
    const { store, cancel } = setup({
      history_open: ({ id }) => (id === 8 ? slow.promise : detail(7, [])),
      history_start_turn: () => ({
        conversation: summary(7),
        user_message_id: 3,
        assistant_message_id: 4,
      }),
    });
    await store.open(7);
    store.send("Hola");
    const pendingOpen = store.open(8);
    await settle();
    await store.open(7);
    slow.resolve(detail(8, []));
    await pendingOpen;
    await settle();
    expect(store.state.conversation?.id).toBe(7);
    expect(cancel).not.toHaveBeenCalled();
  });

  it("store_abrir_otra_a_mitad_guarda_el_parcial", async () => {
    const { store, cancel, emit, runFrames, callsTo } = setup({
      history_open: emptyDetail,
      history_start_turn: () => ({
        conversation: summary(7),
        user_message_id: 3,
        assistant_message_id: 4,
      }),
    });
    await store.open(7);
    store.send("Hola");
    emit(0, delta("Ho"));
    runFrames();
    await store.open(8);
    await settle();
    expect(callsTo("history_finish_turn")).toEqual([
      expect.objectContaining({ outcome: expect.objectContaining({ state: "stopped", content: "Ho" }) }),
    ]);
    expect(cancel).toHaveBeenCalledWith(0);
    expect(store.state.conversation?.id).toBe(8);
  });

  it("store_reabrir_tras_salir_a_mitad_ve_el_parcial", async () => {
    let assistant = stored(2, "assistant", "");
    const { store, emit, runFrames } = setup({
      history_open: () => detail(7, [stored(1, "user", "Hola"), assistant]),
      history_start_turn: () => ({
        conversation: summary(7),
        user_message_id: 1,
        assistant_message_id: 2,
      }),
      history_finish_turn: ({ outcome }) => {
        const result = outcome as Omit<StoredMessage, "id" | "role">;
        assistant = { ...assistant, ...result };
      },
    });
    store.send("Hola");
    await settle();
    emit(0, delta("Ho"));
    runFrames();
    store.newConversation();
    await store.open(7);
    const last = store.state.messages[store.state.messages.length - 1];
    expect(last.content).toBe("Ho");
    expect(last.state).toBe("stopped");
    expect(store.state.status).toBe("idle");
  });
});

describe("ChatStore sin historial", () => {
  it("store_sin_historial_no_llama_a_history", async () => {
    const send = vi.fn<ChatApi["send"]>((_i, _s, _m, _p, onEvent) => {
      onEvent(done);
      return Promise.resolve();
    });
    const frames: Array<() => void> = [];
    const store = new ChatStore({
      api: { send, cancel: () => Promise.resolve(true) },
      schedule: (callback) => {
        frames.push(callback);
      },
    });
    store.send("Hola");
    frames.splice(0).forEach((frame) => frame());
    await store.openDefault();
    expect(store.state.messages[1].state).toBe("complete");
    expect(store.saveWarning).toBeNull();
  });
});
