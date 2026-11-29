import { clearMocks } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { mockTauri, settle } from "../library/test-support";
import { ServerStore } from "./store.svelte";
import type { LogLine, LogsDto, ServerState } from "./types";

afterEach(clearMocks);

const STATUS = "server://status";
const LOG = "server://log";

function line(seq: number): LogLine {
  return { seq, stream: "Stderr", text: `línea ${seq}` };
}

function routes(state: ServerState = "Stopped", logs: LogsDto = { lines: [], dropped: 0 }) {
  return {
    server_status: () => state,
    server_logs: () => logs,
  };
}

describe("ServerStore", () => {
  it("store_aplica_eventos_de_estado", async () => {
    const tauri = mockTauri(routes());
    const store = new ServerStore();
    await store.start();

    tauri.emit(STATUS, { Ready: { port: 8080 } });

    expect(store.state).toEqual({ Ready: { port: 8080 } });
    store.stop();
  });

  it("store_aplica_eventos_de_log", async () => {
    const tauri = mockTauri(routes());
    const store = new ServerStore();
    await store.start();

    tauri.emit(LOG, line(0));
    tauri.emit(LOG, line(0));
    tauri.emit(LOG, line(1));

    expect(store.lines.map((entry) => entry.seq)).toEqual([0, 1]);
    store.stop();
  });

  it("store_hidrata_estado_y_logs", async () => {
    mockTauri(routes({ Ready: { port: 9000 } }, { lines: [line(3), line(4)], dropped: 3 }));
    const store = new ServerStore();

    await store.start();

    expect(store.state).toEqual({ Ready: { port: 9000 } });
    expect(store.lines).toEqual([line(3), line(4)]);
    expect(store.dropped).toBe(3);
    store.stop();
  });

  it("store_conserva_logs_recibidos_durante_la_hidratacion", async () => {
    let answerLogs: (dto: LogsDto) => void = () => undefined;
    const pendingLogs = new Promise<LogsDto>((resolve) => (answerLogs = resolve));
    const tauri = mockTauri({ server_status: () => "Stopped", server_logs: () => pendingLogs });
    const store = new ServerStore();
    const started = store.start();
    await settle();

    tauri.emit(LOG, line(10));
    answerLogs({ lines: Array.from({ length: 10 }, (_, i) => line(i)), dropped: 0 });
    await started;
    tauri.emit(LOG, line(11));

    expect(store.lines.map((entry) => entry.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    store.stop();
  });

  it("store_no_pisa_estado_recibido_durante_la_hidratacion", async () => {
    let answerStatus: (state: ServerState) => void = () => undefined;
    const pendingStatus = new Promise<ServerState>((resolve) => (answerStatus = resolve));
    const tauri = mockTauri({ server_status: () => pendingStatus, server_logs: () => ({ lines: [], dropped: 0 }) });
    const store = new ServerStore();
    const started = store.start();
    await settle();

    tauri.emit(STATUS, { Ready: { port: 8080 } });
    answerStatus({ Starting: { port: 8080 } });
    await started;

    expect(store.state).toEqual({ Ready: { port: 8080 } });
    store.stop();
  });

  it("store_vacia_logs_al_reiniciar", async () => {
    const tauri = mockTauri(routes("Stopped", { lines: [line(3), line(4)], dropped: 3 }));
    const store = new ServerStore();
    await store.start();
    tauri.emit(STATUS, { Error: { kind: "Exited", message: "x", suggested_port: null } });

    tauri.emit(STATUS, { Starting: { port: 8080 } });
    tauri.emit(LOG, line(5));

    expect(store.lines).toEqual([line(5)]);
    expect(store.dropped).toBe(0);
    store.stop();
  });

  it("store_conserva_logs_al_pasar_a_listo_y_parar", async () => {
    const tauri = mockTauri(routes("Stopped", { lines: [line(3)], dropped: 3 }));
    const store = new ServerStore();
    await store.start();

    tauri.emit(STATUS, { Ready: { port: 8080 } });
    tauri.emit(STATUS, "Stopping");
    tauri.emit(STATUS, "Stopped");

    expect(store.lines).toEqual([line(3)]);
    expect(store.dropped).toBe(3);
    store.stop();
  });

  it("store_limpiar_vista_vacia_lineas_y_descartadas", async () => {
    const tauri = mockTauri(routes("Stopped", { lines: [line(3), line(4)], dropped: 3 }));
    const store = new ServerStore();
    await store.start();
    const callsBefore = tauri.calls.length;

    store.clearView();

    expect(store.lines).toEqual([]);
    expect(store.dropped).toBe(0);
    expect(tauri.calls).toHaveLength(callsBefore);
    store.stop();
  });

  it("store_libera_oyentes_al_parar", async () => {
    const tauri = mockTauri(routes());
    const store = new ServerStore();
    await store.start();
    expect(tauri.activeListeners(STATUS)).toBe(1);
    expect(tauri.activeListeners(LOG)).toBe(1);

    store.stop();

    expect(tauri.activeListeners(STATUS)).toBe(0);
    expect(tauri.activeListeners(LOG)).toBe(0);
  });

  it("store_descarta_hidratacion_tardia", async () => {
    let answerLogs: (dto: LogsDto) => void = () => undefined;
    const pendingLogs = new Promise<LogsDto>((resolve) => (answerLogs = resolve));
    mockTauri({
      server_status: () => ({ Ready: { port: 8080 } }),
      server_logs: () => pendingLogs,
    });
    const store = new ServerStore();
    const started = store.start();
    await settle();

    store.stop();
    answerLogs({ lines: [line(0)], dropped: 7 });
    await started;

    expect(store.lines).toEqual([]);
    expect(store.dropped).toBe(0);
  });

  it("store_descarta_estado_tardio", async () => {
    let answerStatus: (state: ServerState) => void = () => undefined;
    const pendingStatus = new Promise<ServerState>((resolve) => (answerStatus = resolve));
    mockTauri({ server_status: () => pendingStatus, server_logs: () => ({ lines: [], dropped: 0 }) });
    const store = new ServerStore();
    const started = store.start();
    await settle();

    store.stop();
    answerStatus({ Ready: { port: 8080 } });
    await started;

    expect(store.state).toBe("Stopped");
  });

  it("start_y_stop_inmediato_no_deja_suscripciones", async () => {
    const tauri = mockTauri(routes());
    const store = new ServerStore();

    const started = store.start();
    store.stop();
    await started;

    expect(tauri.activeListeners(STATUS)).toBe(0);
    expect(tauri.activeListeners(LOG)).toBe(0);
  });

  it("start_concurrente_no_pierde_suscripciones", async () => {
    const tauri = mockTauri(routes());
    const store = new ServerStore();

    await Promise.all([store.start(), store.start()]);
    expect(tauri.activeListeners(STATUS)).toBe(1);

    store.stop();
    expect(tauri.activeListeners(STATUS)).toBe(0);
    expect(tauri.activeListeners(LOG)).toBe(0);
  });
});
