import { describe, expect, it, vi } from "vitest";
import type { HistoryApi } from "./api";
import { HistoryList } from "./list.svelte";
import type { ConversationSummary, HistoryStatus } from "./types";

function summary(id: number, title = `T${id}`): ConversationSummary {
  return { id, title, model_file: null, created_at: 1, updated_at: 1 };
}

const available: HistoryStatus = { available: true, recovered: false };

function setup(initial: ConversationSummary[] = []) {
  const api = {
    status: vi.fn(async () => available),
    list: vi.fn(async () => initial),
    rename: vi.fn(async (id: number, title: string) => summary(id, title)),
    remove: vi.fn(async () => undefined),
  };
  return { api, history: new HistoryList(api as unknown as HistoryApi) };
}

function ids(history: HistoryList): number[] {
  return history.conversations.map((conversation) => conversation.id);
}

describe("HistoryList", () => {
  it("lista_historial_carga_estado_y_lista", async () => {
    const list = [summary(1)];
    const { api, history } = setup(list);
    api.status.mockResolvedValueOnce({ available: true, recovered: true });

    await history.refresh();

    expect(history.availability).toEqual({ available: true, recovered: true });
    expect(history.conversations).toEqual(list);
    expect(history.status).toBe("idle");
  });

  it("lista_historial_no_disponible_no_lista", async () => {
    const { api, history } = setup([summary(1)]);
    api.status.mockResolvedValueOnce({ available: false, recovered: false });

    await history.refresh();

    expect(api.list).not.toHaveBeenCalled();
    expect(history.conversations).toEqual([]);
  });

  it("lista_historial_error_y_reintento", async () => {
    const { api, history } = setup([summary(1)]);
    api.list.mockRejectedValueOnce({ code: "HistoryBusy", message: "Ocupado" });

    await history.refresh();
    expect(history.status).toBe("error");
    expect(history.error).toBe("Ocupado");

    await history.refresh();
    expect(history.status).toBe("idle");
    expect(ids(history)).toEqual([1]);
  });

  it("lista_historial_respuesta_tardia_no_pisa", async () => {
    const { api, history } = setup();
    let releaseFirst!: (list: ConversationSummary[]) => void;
    api.list
      .mockImplementationOnce(
        () => new Promise((resolve) => (releaseFirst = resolve)),
      )
      .mockResolvedValueOnce([summary(2)]);

    const first = history.refresh();
    await Promise.resolve();
    await Promise.resolve();
    await history.refresh();
    releaseFirst([summary(1)]);
    await first;

    expect(ids(history)).toEqual([2]);
    expect(history.status).toBe("idle");
  });

  it("lista_historial_upsert_pone_primera", async () => {
    const { history } = setup([summary(3), summary(5)]);
    await history.refresh();

    history.upsert(summary(5, "Nuevo"));
    history.upsert(summary(9));

    expect(ids(history)).toEqual([9, 5, 3]);
    expect(history.conversations[1].title).toBe("Nuevo");
  });

  it("lista_historial_renombrar_actualiza", async () => {
    const { history } = setup([summary(3), summary(7), summary(9)]);
    await history.refresh();

    await history.rename(7, "N");

    expect(ids(history)).toEqual([3, 7, 9]);
    expect(history.conversations[1].title).toBe("N");
  });

  it("lista_historial_borrar_quita", async () => {
    const { api, history } = setup([summary(3), summary(7)]);
    await history.refresh();

    await history.remove(7);

    expect(ids(history)).toEqual([3]);
    expect(api.remove).toHaveBeenCalledWith(7);
  });

  it("lista_historial_borrar_propaga_rechazo", async () => {
    const { api, history } = setup([summary(7)]);
    await history.refresh();
    const error = { code: "HistoryBusy", message: "M" };
    api.remove.mockRejectedValueOnce(error);

    await expect(history.remove(7)).rejects.toBe(error);
    expect(ids(history)).toEqual([7]);
  });
});
