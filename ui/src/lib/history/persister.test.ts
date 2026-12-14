import { describe, expect, it, vi } from "vitest";
import type { HistoryApi } from "./api";
import { TurnPersister } from "./persister";
import type { ConversationSummary, TurnOutcome, TurnStarted } from "./types";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function summary(id: number): ConversationSummary {
  return { id, title: "T", model_file: null, created_at: 1, updated_at: 1 };
}

function started(
  conversationId: number,
  assistantMessageId: number,
): TurnStarted {
  return {
    conversation: summary(conversationId),
    user_message_id: assistantMessageId - 1,
    assistant_message_id: assistantMessageId,
  };
}

const outcome: TurnOutcome = {
  content: "x",
  reasoning: "",
  state: "complete",
  error: null,
  finish_reason: "stop",
  timings: null,
};

function setup() {
  const calls: string[] = [];
  const api = {
    startTurn: vi.fn<HistoryApi["startTurn"]>(async () => started(1, 2)),
    finishTurn: vi.fn<HistoryApi["finishTurn"]>(async () => undefined),
    discardTurn: vi.fn<HistoryApi["discardTurn"]>(async () => undefined),
  };
  const tracked: Pick<HistoryApi, "startTurn" | "finishTurn" | "discardTurn"> =
    {
      startTurn: (...args) => {
        calls.push("history_start_turn");
        return api.startTurn(...args);
      },
      finishTurn: (...args) => {
        calls.push("history_finish_turn");
        return api.finishTurn(...args);
      },
      discardTurn: (...args) => {
        calls.push("history_discard_turn");
        return api.discardTurn(...args);
      },
    };
  const onFailure = vi.fn();
  const onTurnStarted = vi.fn();
  const persister = new TurnPersister({
    api: tracked as HistoryApi,
    onFailure,
    onTurnStarted,
  });
  return { persister, api, calls, onFailure, onTurnStarted };
}

describe("TurnPersister", () => {
  it("persister_inicia_y_termina_en_orden", async () => {
    const { persister, api } = setup();
    const start = deferred<TurnStarted>();
    api.startTurn.mockReturnValueOnce(start.promise);
    const session = persister.newSession(null);

    persister.beginTurn(session, 0, "a", "Hola");
    persister.finishTurn("a", outcome);
    await Promise.resolve();
    expect(api.finishTurn).not.toHaveBeenCalled();

    start.resolve(started(1, 22));
    await persister.idle();
    expect(api.finishTurn).toHaveBeenCalledWith(22, outcome);
  });

  it("persister_segundo_turno_usa_id_de_conversacion", async () => {
    const { persister, api } = setup();
    api.startTurn
      .mockResolvedValueOnce(started(5, 2))
      .mockResolvedValueOnce(started(5, 4));
    const session = persister.newSession(null);

    persister.beginTurn(session, 0, "a", "Uno");
    persister.beginTurn(session, 1, "b", "Dos");
    await persister.idle();

    expect(api.startTurn.mock.calls[0]).toEqual([null, "Uno"]);
    expect(api.startTurn.mock.calls[1]).toEqual([5, "Dos"]);
  });

  it("persister_sesion_abierta_usa_su_id", async () => {
    const { persister, api } = setup();
    const session = persister.newSession(7);
    persister.beginTurn(session, 0, "a", "Hola");
    await persister.idle();
    expect(api.startTurn).toHaveBeenCalledWith(7, "Hola");
  });

  it("persister_fallo_detiene_la_sesion", async () => {
    const { persister, api, onFailure } = setup();
    api.startTurn.mockRejectedValueOnce({ code: "HistoryBusy", message: "M" });
    const session = persister.newSession(null);

    persister.beginTurn(session, 0, "a", "Hola");
    persister.finishTurn("a", outcome);
    persister.beginTurn(session, 1, "b", "Otra");
    await persister.idle();

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith("M");
    expect(api.startTurn).toHaveBeenCalledTimes(1);
    expect(api.finishTurn).not.toHaveBeenCalled();
  });

  it("persister_no_disponible_es_silencioso", async () => {
    const { persister, api, onFailure } = setup();
    api.startTurn.mockRejectedValueOnce({
      code: "HistoryUnavailable",
      message: "U",
    });
    const session = persister.newSession(null);

    persister.beginTurn(session, 0, "a", "Hola");
    persister.finishTurn("a", outcome);
    await persister.idle();

    expect(onFailure).not.toHaveBeenCalled();
    expect(api.finishTurn).not.toHaveBeenCalled();
  });

  it("persister_sesion_nueva_tras_fallo_reintenta", async () => {
    const { persister, api } = setup();
    api.startTurn.mockRejectedValueOnce({ code: "HistoryBusy", message: "M" });
    const failed = persister.newSession(null);
    persister.beginTurn(failed, 0, "a", "Hola");

    const fresh = persister.newSession(null);
    persister.beginTurn(fresh, 1, "b", "Otra");
    await persister.idle();

    expect(api.startTurn).toHaveBeenCalledTimes(2);
    expect(api.startTurn.mock.calls[1]).toEqual([null, "Otra"]);
  });

  it("persister_not_found_se_ignora", async () => {
    const { persister, api, onFailure } = setup();
    api.finishTurn.mockRejectedValueOnce({
      code: "HistoryNotFound",
      message: "N",
    });
    const session = persister.newSession(null);

    persister.beginTurn(session, 0, "a", "Hola");
    persister.finishTurn("a", outcome);
    persister.beginTurn(session, 1, "b", "Otra");
    await persister.idle();

    expect(onFailure).not.toHaveBeenCalled();
    expect(api.startTurn).toHaveBeenCalledTimes(2);
  });

  it("persister_descartar_antes_de_reiniciar", async () => {
    const { persister, calls } = setup();
    const session = persister.newSession(null);
    persister.beginTurn(session, 0, "a", "Hola");
    await persister.idle();
    calls.length = 0;

    persister.discardTurn("a");
    persister.beginTurn(session, 1, "b", "Hola");
    await persister.idle();

    expect(calls).toEqual(["history_discard_turn", "history_start_turn"]);
  });

  it("persister_descartar_tras_terminar", async () => {
    const { persister, calls } = setup();
    const session = persister.newSession(null);
    const failure: TurnOutcome = {
      ...outcome,
      state: "error",
      error: "fallo",
    };

    persister.beginTurn(session, 0, "a", "Hola");
    persister.finishTurn("a", failure);
    persister.discardTurn("a");
    persister.beginTurn(session, 1, "b", "Hola");
    await persister.idle();

    expect(calls).toEqual([
      "history_start_turn",
      "history_finish_turn",
      "history_discard_turn",
      "history_start_turn",
    ]);
  });

  it("persister_descartar_turno_cargado", async () => {
    const { persister, api } = setup();
    const session = persister.newSession(7);
    persister.registerLoadedTurn(session, "h12", 12);

    persister.discardTurn("h12");
    await persister.idle();

    expect(api.discardTurn).toHaveBeenCalledWith(12);
  });

  it("persister_notifica_turno_iniciado", async () => {
    const { persister, api, onTurnStarted } = setup();
    const result = started(1, 2);
    api.startTurn.mockResolvedValueOnce(result);
    const session = persister.newSession(null);

    persister.beginTurn(session, 3, "a", "Hola");
    await persister.idle();

    expect(onTurnStarted).toHaveBeenCalledTimes(1);
    expect(onTurnStarted.mock.calls[0][0]).toBe(3);
    expect(onTurnStarted.mock.calls[0][1]).toBe(result);
  });
});
