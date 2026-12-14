import { describe, expect, it } from "vitest";
import { canChat, initialState, reduce, toRequestMessages } from "./state";
import type { ChatAction, ChatState } from "./state";
import type { ChatEvent } from "./types";
import type { ServerState } from "../server/types";
import type {
  ConversationDetail,
  ConversationSummary,
  StoredMessage,
} from "../history/types";

const send = (text: string): ChatAction => ({ type: "send", text });
const event = (requestId: number, payload: ChatEvent): ChatAction => ({
  type: "event",
  requestId,
  event: payload,
});
const delta = (content: string): ChatEvent => ({ type: "Delta", content });
const done: ChatEvent = { type: "Done", finish_reason: "stop", timings: null };

function run(actions: ChatAction[], from: ChatState = initialState): ChatState {
  return actions.reduce(reduce, from);
}

/** Un turno completo que empieza en `requestId`. */
function turn(requestId: number, user: string, answer: string): ChatAction[] {
  return [send(user), event(requestId, delta(answer)), event(requestId, done)];
}

const assistantOf = (state: ChatState) =>
  state.messages[state.messages.length - 1];

describe("reducer del chat", () => {
  it("reducer_envio_anade_usuario_y_asistente_en_streaming", () => {
    const state = run([send("Hola")]);

    expect(state.messages).toHaveLength(2);
    expect(state.messages[0]).toMatchObject({
      role: "user",
      content: "Hola",
      state: "complete",
    });
    expect(state.messages[1]).toMatchObject({
      role: "assistant",
      content: "",
      state: "streaming",
    });
    expect(state.status).toBe("generating");
    expect(state.activeRequestId).toBe(0);
    expect(state.nextRequestId).toBe(1);
  });

  it("reducer_envio_recorta_e_ignora_vacio", () => {
    expect(reduce(initialState, send("   "))).toBe(initialState);
    expect(run([send("  Hola  ")]).messages[0].content).toBe("Hola");
  });

  it("reducer_envio_ignorado_mientras_genera", () => {
    const generating = run([send("Hola")]);

    expect(reduce(generating, send("x"))).toBe(generating);
  });

  it("reducer_acumula_deltas_en_el_mensaje", () => {
    const state = run([
      send("Hola"),
      event(0, delta("Ho")),
      event(0, delta("la")),
    ]);

    expect(assistantOf(state).content).toBe("Hola");
    expect(assistantOf(state).state).toBe("streaming");
  });

  it("reducer_done_guarda_timings_y_motivo", () => {
    const timings = {
      prompt_n: 1000,
      cache_n: 200,
      predicted_n: 412,
      predicted_ms: 10842,
    };

    const state = run([
      send("Hola"),
      event(0, delta("a")),
      event(0, { type: "Done", finish_reason: "length", timings }),
    ]);

    expect(assistantOf(state)).toMatchObject({
      state: "complete",
      finishReason: "length",
    });
    expect(assistantOf(state).timings).toEqual(timings);
  });

  it("reducer_done_sin_timings", () => {
    const state = run([send("Hola"), event(0, delta("a")), event(0, done)]);

    expect(assistantOf(state).timings).toBeNull();
    expect(assistantOf(state).finishReason).toBe("stop");
  });

  it("reducer_done_marca_completo_e_idle", () => {
    const state = run([send("Hola"), event(0, delta("Hola")), event(0, done)]);

    expect(assistantOf(state).state).toBe("complete");
    expect(state.status).toBe("idle");
    expect(state.activeRequestId).toBeNull();
  });

  it("reducer_cancelled_marca_detenido_y_conserva_texto", () => {
    const state = run([
      send("Hola"),
      event(0, delta("Ho")),
      event(0, { type: "Cancelled" }),
    ]);

    expect(assistantOf(state)).toMatchObject({
      state: "stopped",
      content: "Ho",
    });
    expect(state.status).toBe("idle");
  });

  it("reducer_error_sin_tokens_marca_error", () => {
    const state = run([
      send("Hola"),
      event(0, { type: "Error", kind: "Connect", message: "sin conexión" }),
    ]);

    expect(assistantOf(state)).toMatchObject({
      state: "error",
      error: "sin conexión",
    });
    expect(state.status).toBe("idle");
    expect(state.activeRequestId).toBeNull();
  });

  it("reducer_error_tras_deltas_marca_interrumpido", () => {
    const state = run([
      send("Hola"),
      event(0, delta("Ho")),
      event(0, { type: "Error", kind: "Interrupted", message: "cortado" }),
    ]);

    expect(assistantOf(state)).toMatchObject({
      state: "interrupted",
      content: "Ho",
      error: "cortado",
    });
    expect(state.status).toBe("idle");
  });

  it("reducer_error_not_ready_marca_error", () => {
    const state = run([
      send("Hola"),
      event(0, { type: "Error", kind: "NotReady", message: "no está listo" }),
    ]);

    expect(assistantOf(state)).toMatchObject({
      state: "error",
      error: "no está listo",
    });
    expect(state.status).toBe("idle");
  });

  it("reducer_acumula_razonamiento_aparte", () => {
    const state = run([
      send("Hola"),
      event(0, { type: "Reasoning", content: "a" }),
      event(0, { type: "Reasoning", content: "b" }),
      event(0, delta("c")),
    ]);

    expect(assistantOf(state)).toMatchObject({ reasoning: "ab", content: "c" });
  });

  it("reducer_ignora_eventos_de_peticion_antigua", () => {
    const state = run([
      send("Hola"),
      { type: "newConversation" },
      event(0, delta("tarde")),
    ]);

    expect(state.messages).toEqual([]);
    expect(state.status).toBe("idle");
  });

  it("reducer_nueva_conversacion_no_reutiliza_ids_de_peticion", () => {
    const state = run([
      send("a"),
      { type: "newConversation" },
      send("b"),
      event(0, delta("tarde")),
    ]);

    expect(state.activeRequestId).toBe(1);
    expect(state.nextRequestId).toBe(2);
    expect(assistantOf(state)).toMatchObject({
      role: "assistant",
      content: "",
    });
  });

  it("reducer_nueva_conversacion_vacia_y_conserva_prompt", () => {
    const state = run([
      { type: "setSystemPrompt", text: "S" },
      ...turn(0, "Hola", "Buenas"),
      { type: "newConversation" },
    ]);

    expect(state.messages).toEqual([]);
    expect(state.systemPrompt).toBe("S");
    expect(state.status).toBe("idle");
    expect(state.activeRequestId).toBeNull();
  });

  it("reducer_asigna_ids_de_peticion_correlativos", () => {
    const state = run([...turn(0, "a", "b"), send("c")]);

    expect(state.activeRequestId).toBe(1);
    expect(state.nextRequestId).toBe(2);
  });
});

describe("mensajes de la petición", () => {
  it("mensajes_peticion_incluyen_historial_completo", () => {
    const state = run([
      ...turn(0, "u1", "a1"),
      ...turn(1, "u2", "a2"),
      send("u3"),
    ]);

    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "u1" },
      { role: "assistant", content: "a1" },
      { role: "user", content: "u2" },
      { role: "assistant", content: "a2" },
      { role: "user", content: "u3" },
    ]);
  });

  it("mensajes_peticion_excluyen_turnos_fallidos", () => {
    const failed: ChatAction[] = [
      send("falla"),
      event(0, { type: "Error", kind: "Connect", message: "x" }),
    ];
    const state = run([...failed, ...turn(1, "ok", "bien")]);

    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "ok" },
      { role: "assistant", content: "bien" },
    ]);
  });

  it("mensajes_peticion_excluyen_turnos_con_respuesta_vacia", () => {
    const state = run([send("x"), event(0, { type: "Cancelled" })]);

    expect(toRequestMessages(state)).toEqual([]);
  });

  it("mensajes_peticion_conservan_parcial_detenido", () => {
    const state = run([
      send("Hola"),
      event(0, delta("Ho")),
      event(0, { type: "Cancelled" }),
    ]);

    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "Hola" },
      { role: "assistant", content: "Ho" },
    ]);
  });

  it("mensajes_peticion_conservan_parcial_interrumpido", () => {
    const state = run([
      send("Hola"),
      event(0, delta("Ho")),
      event(0, { type: "Error", kind: "Interrupted", message: "m" }),
    ]);

    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "Hola" },
      { role: "assistant", content: "Ho" },
    ]);
  });

  it("mensajes_peticion_excluyen_razonamiento", () => {
    const state = run([
      send("Hola"),
      event(0, { type: "Reasoning", content: "pienso" }),
      event(0, delta("Buenas")),
      event(0, done),
    ]);

    const assistant = toRequestMessages(state)[1];
    expect(Object.keys(assistant).sort()).toEqual(["content", "role"]);
  });
});

describe("canChat", () => {
  it("puede_chatear_solo_con_servidor_listo", () => {
    const error: ServerState = {
      Error: { kind: "Exited", message: "m", suggested_port: null },
    };
    const cases: [ServerState, boolean][] = [
      ["Stopped", false],
      [{ Starting: { port: 8080 } }, false],
      [{ Ready: { port: 8080 } }, true],
      ["Stopping", false],
      [error, false],
    ];

    for (const [server, expected] of cases) {
      expect(canChat(server)).toBe(expected);
    }
  });
});

describe("reducer del chat: reintentar", () => {
  const retry: ChatAction = { type: "retry" };
  const failure = (requestId: number): ChatAction =>
    event(requestId, { type: "Error", kind: "Connect", message: "X" });

  it("reducer_reintentar_reenvia_el_ultimo_usuario", () => {
    const state = run([send("Hola"), failure(0), retry]);

    expect(state.messages).toHaveLength(2);
    expect(state.messages[0]).toMatchObject({ role: "user", content: "Hola" });
    expect(state.messages[1]).toMatchObject({
      role: "assistant",
      state: "streaming",
      content: "",
    });
    expect(state.activeRequestId).toBe(1);
    expect(state.nextRequestId).toBe(2);
    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "Hola" },
    ]);
  });

  it("reducer_reintentar_interrumpido_descarta_el_parcial", () => {
    const state = run([
      ...turn(0, "a", "b"),
      send("c"),
      event(1, delta("Par")),
      event(1, { type: "Error", kind: "Interrupted", message: "X" }),
      retry,
    ]);

    expect(state.messages).toHaveLength(4);
    expect(assistantOf(state).content).toBe("");
    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "a" },
      { role: "assistant", content: "b" },
      { role: "user", content: "c" },
    ]);
  });

  it("reducer_reintentar_ignorado_si_genera", () => {
    const generating = run([send("Hola")]);

    expect(reduce(generating, retry)).toBe(generating);
  });

  it.each([
    ["complete", [event(0, delta("a")), event(0, done)]],
    ["stopped", [event(0, { type: "Cancelled" })]],
  ])("reducer_reintentar_ignorado_sin_fallo (%s)", (_name, events) => {
    const state = run([send("Hola"), ...events]);

    expect(reduce(state, retry)).toBe(state);
  });

  it("reducer_reintentar_sin_mensajes", () => {
    expect(reduce(initialState, retry)).toBe(initialState);
  });
});

describe("reducer del chat: contexto usado", () => {
  const timings = {
    prompt_n: 1000,
    cache_n: 200,
    predicted_n: 84,
    predicted_ms: 2000,
  };
  const doneWith = (value: typeof timings | null): ChatEvent => ({
    type: "Done",
    finish_reason: "stop",
    timings: value,
  });

  it("reducer_done_actualiza_contexto_usado", () => {
    const state = run([
      send("Hola"),
      event(0, delta("a")),
      event(0, doneWith(timings)),
    ]);

    expect(state.contextUsed).toBe(1284);
  });

  it("reducer_done_sin_timings_conserva_contexto", () => {
    const state = run([
      send("Hola"),
      event(0, delta("a")),
      event(0, doneWith(timings)),
      send("Otra"),
      event(1, delta("b")),
      event(1, doneWith(null)),
    ]);

    expect(state.contextUsed).toBe(1284);
  });

  it("reducer_nueva_conversacion_reinicia_contexto", () => {
    const used = run([
      send("Hola"),
      event(0, delta("a")),
      event(0, doneWith(timings)),
    ]);

    expect(reduce(used, { type: "newConversation" }).contextUsed).toBeNull();
  });

  it("reducer_estado_inicial_sin_contexto", () => {
    expect(initialState.contextUsed).toBeNull();
  });

  it.each([
    [0.76, 0.75],
    [0.73, 0.75],
    [0.72, 0.7],
  ])("reducer_temperatura_en_pasos_de_005 %#", (value, expected) => {
    expect(run([{ type: "setTemperature", value }]).temperature).toBe(expected);
  });

  it("reducer_temperatura_redondea", () => {
    expect(
      run([{ type: "setTemperature", value: 0.7000000001 }]).temperature,
    ).toBe(0.7);
  });

  it.each([
    [2.5, 2],
    [-1, 0],
  ])("reducer_temperatura_acotada %#", (value, expected) => {
    expect(run([{ type: "setTemperature", value }]).temperature).toBe(expected);
  });

  it("reducer_max_tokens", () => {
    const limited = run([{ type: "setMaxTokens", value: 1024 }]);
    expect(limited.maxTokens).toBe(1024);
    expect(
      reduce(limited, { type: "setMaxTokens", value: null }).maxTokens,
    ).toBeNull();
  });

  it("reducer_restablecer_muestreo", () => {
    const state = run([
      { type: "setTemperature", value: 0.7 },
      { type: "setMaxTokens", value: 1024 },
      { type: "resetSampling" },
    ]);
    expect(state.temperature).toBeNull();
    expect(state.maxTokens).toBeNull();
  });

  it("reducer_nueva_conversacion_conserva_muestreo", () => {
    const state = run([
      { type: "setTemperature", value: 0.7 },
      { type: "setMaxTokens", value: 1024 },
      { type: "newConversation" },
    ]);
    expect(state.temperature).toBe(0.7);
    expect(state.maxTokens).toBe(1024);
  });
});

describe("reducer del chat: estado sin cambios", () => {
  it("reducer_prompt_igual_devuelve_el_mismo_estado", () => {
    const state = run([{ type: "setSystemPrompt", text: "S" }]);

    expect(reduce(state, { type: "setSystemPrompt", text: "S" })).toBe(state);
  });

  it("reducer_prompt_distinto_devuelve_estado_nuevo", () => {
    const state = run([{ type: "setSystemPrompt", text: "S" }]);

    const next = reduce(state, { type: "setSystemPrompt", text: "T" });

    expect(next).not.toBe(state);
    expect(next.systemPrompt).toBe("T");
  });

  it("reducer_nueva_conversacion_sobre_vacio_devuelve_el_mismo_estado", () => {
    expect(reduce(initialState, { type: "newConversation" })).toBe(
      initialState,
    );
  });

  it("reducer_nueva_conversacion_con_contexto_crea_estado", () => {
    const state: ChatState = { ...initialState, contextUsed: 10 };

    const next = reduce(state, { type: "newConversation" });

    expect(next).not.toBe(state);
    expect(next.contextUsed).toBeNull();
  });
});

const summary = (id: number, title = "Título"): ConversationSummary => ({
  id,
  title,
  model_file: "qwen.gguf",
  created_at: 1,
  updated_at: 2,
});

const stored = (
  id: number,
  role: "user" | "assistant",
  over: Partial<StoredMessage> = {},
): StoredMessage => ({
  id,
  role,
  content: role === "user" ? `u${id}` : `a${id}`,
  reasoning: "",
  state: "complete",
  error: null,
  finish_reason: null,
  timings: null,
  ...over,
});

const detail = (messages: StoredMessage[], id = 7): ConversationDetail => ({
  ...summary(id),
  messages,
});

const load = (loaded: ConversationDetail): ChatAction => ({
  type: "load",
  detail: loaded,
});

describe("reducer del chat con historial", () => {
  it("reducer_carga_conversacion_guardada", () => {
    const before: ChatState = {
      ...initialState,
      nextRequestId: 5,
      systemPrompt: "S",
      temperature: 0.7,
    };
    const messages = [
      stored(1, "user"),
      stored(2, "assistant"),
      stored(3, "user"),
      stored(4, "assistant"),
    ];

    const state = reduce(before, load(detail(messages)));

    expect(state.messages.map((msg) => msg.id)).toEqual([
      "h1",
      "h2",
      "h3",
      "h4",
    ]);
    expect(state.conversation).toEqual({
      id: 7,
      title: "Título",
      modelFile: "qwen.gguf",
    });
    expect(state.status).toBe("idle");
    expect(state.activeRequestId).toBeNull();
    expect(state.nextRequestId).toBe(5);
    expect(state.systemPrompt).toBe("S");
    expect(state.temperature).toBe(0.7);
  });

  it("reducer_carga_no_cambia_el_prompt_global", () => {
    const before: ChatState = { ...initialState, systemPrompt: "Global" };

    expect(
      reduce(before, load(detail([stored(1, "user"), stored(2, "assistant")])))
        .systemPrompt,
    ).toBe("Global");
  });

  it("reducer_carga_calcula_contexto", () => {
    const timings = {
      prompt_n: 1000,
      cache_n: 200,
      predicted_n: 412,
      predicted_ms: 5,
    };

    const state = reduce(
      initialState,
      load(detail([stored(1, "user"), stored(2, "assistant", { timings })])),
    );

    expect(state.contextUsed).toBe(1612);
  });

  it("reducer_carga_sin_timings_contexto_nulo", () => {
    const state = reduce(
      { ...initialState, contextUsed: 9 },
      load(detail([stored(1, "user"), stored(2, "assistant")])),
    );

    expect(state.contextUsed).toBeNull();
  });

  it("reducer_carga_respeta_reglas_de_envio", () => {
    const messages = [
      stored(1, "user"),
      stored(2, "assistant"),
      stored(3, "user"),
      stored(4, "assistant", { content: "", state: "error", error: "" }),
    ];

    const state = run([load(detail(messages)), send("Nuevo")]);

    expect(toRequestMessages(state)).toEqual([
      { role: "user", content: "u1" },
      { role: "assistant", content: "a2" },
      { role: "user", content: "Nuevo" },
    ]);
  });

  it("reducer_carga_conserva_error_y_razonamiento", () => {
    const messages = [
      stored(1, "user"),
      stored(2, "assistant", {
        reasoning: "r",
        state: "interrupted",
        error: "E",
      }),
      stored(3, "user"),
      stored(4, "assistant"),
    ];

    const state = reduce(initialState, load(detail(messages)));

    expect(state.messages[1]).toMatchObject({
      reasoning: "r",
      state: "interrupted",
      error: "E",
    });
    expect("error" in state.messages[3]).toBe(false);
  });

  it("reducer_guardado_pone_conversacion", () => {
    const sent = run([send("Hola")]);

    const state = reduce(sent, {
      type: "conversationSaved",
      requestId: 0,
      summary: summary(7),
    });

    expect(state.conversation).toEqual({
      id: 7,
      title: "Título",
      modelFile: "qwen.gguf",
    });
  });

  it("reducer_guardado_tardio_se_ignora", () => {
    const abandoned = run([send("Hola"), { type: "newConversation" }]);

    const state = reduce(abandoned, {
      type: "conversationSaved",
      requestId: 0,
      summary: summary(7),
    });

    expect(state).toBe(abandoned);
    expect(state.conversation).toBeNull();
  });

  it("reducer_renombrado_solo_si_coincide", () => {
    const opened = reduce(
      initialState,
      load(detail([stored(1, "user"), stored(2, "assistant")], 7)),
    );

    const other = reduce(opened, {
      type: "conversationRenamed",
      summary: summary(8, "N"),
    });
    const same = reduce(opened, {
      type: "conversationRenamed",
      summary: summary(7, "N"),
    });

    expect(other).toBe(opened);
    expect(same.conversation?.title).toBe("N");
  });

  it("reducer_nueva_conversacion_quita_conversacion", () => {
    const opened: ChatState = {
      ...initialState,
      conversation: { id: 7, title: "T", modelFile: null },
    };

    const next = reduce(opened, { type: "newConversation" });

    expect(next).not.toBe(opened);
    expect(next.conversation).toBeNull();
  });
});
