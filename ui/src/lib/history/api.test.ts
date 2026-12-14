import { describe, expect, it, vi } from "vitest";
import { createHistoryApi } from "./api";
import type { TurnOutcome } from "./types";

function setup(invoke = vi.fn().mockResolvedValue(undefined)) {
  return { api: createHistoryApi({ invoke }), invoke };
}

const outcome: TurnOutcome = {
  content: "Buenas",
  reasoning: "",
  state: "complete",
  error: null,
  finish_reason: "stop",
  timings: null,
};

describe("createHistoryApi", () => {
  it("api_historial_inicio_de_turno_args", async () => {
    const { api, invoke } = setup();
    await api.startTurn(null, "Hola");
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][0]).toBe("history_start_turn");
    expect(invoke.mock.calls[0][1]).toEqual({ conversationId: null, userContent: "Hola" });
  });

  it("api_historial_fin_de_turno_args", async () => {
    const { api, invoke } = setup();
    await api.finishTurn(2, outcome);
    expect(invoke.mock.calls[0][0]).toBe("history_finish_turn");
    expect(invoke.mock.calls[0][1]).toEqual({ assistantMessageId: 2, outcome });
  });

  it("api_historial_descartar_renombrar_borrar_args", async () => {
    const { api, invoke } = setup();
    await api.discardTurn(2);
    await api.rename(7, "N");
    await api.remove(7);
    expect(invoke.mock.calls[0]).toEqual(["history_discard_turn", { assistantMessageId: 2 }]);
    expect(invoke.mock.calls[1]).toEqual(["history_rename", { id: 7, title: "N" }]);
    expect(invoke.mock.calls[2]).toEqual(["history_delete", { id: 7 }]);
  });

  it("api_historial_lista_y_abrir", async () => {
    const listed = [{ id: 7 }];
    const opened = { id: 7, messages: [] };
    const invoke = vi.fn().mockResolvedValueOnce(listed).mockResolvedValueOnce(opened);
    const { api } = setup(invoke);

    const list = await api.list();
    const detail = await api.open(7);

    expect(invoke.mock.calls[0]).toEqual(["history_list", {}]);
    expect(invoke.mock.calls[1]).toEqual(["history_open", { id: 7 }]);
    expect(list).toBe(listed);
    expect(detail).toBe(opened);
  });

  it("api_historial_estado", async () => {
    const status = { available: true, recovered: false };
    const { api, invoke } = setup(vi.fn().mockResolvedValue(status));
    expect(await api.status()).toBe(status);
    expect(invoke.mock.calls[0]).toEqual(["history_status", {}]);
  });

  it("api_historial_propaga_rechazo", async () => {
    const ipcError = { code: "HistoryUnavailable", message: "El historial no está disponible" };
    const { api } = setup(vi.fn().mockRejectedValue(ipcError));
    await expect(api.list()).rejects.toBe(ipcError);
    await expect(api.startTurn(null, "x")).rejects.toBe(ipcError);
  });
});
