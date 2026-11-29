import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import type { ErrorPayload } from "../errors";
import { onServerLog, serverStart } from "./api";
import type { LogLine } from "./types";

afterEach(clearMocks);

describe("api del servidor", () => {
  it("server_start_invoca_el_comando", async () => {
    const calls: [string, unknown][] = [];
    mockIPC((cmd, args) => {
      calls.push([cmd, args]);
      return undefined;
    });

    await serverStart("C:\\m.gguf");

    expect(calls).toEqual([["server_start", { modelId: "C:\\m.gguf" }]]);
  });

  it("server_api_propaga_error", async () => {
    const payload: ErrorPayload = { code: "PortBusy", message: "El puerto 8080 está ocupado" };
    mockIPC(() => Promise.reject(payload));

    await expect(serverStart("m.gguf")).rejects.toBe(payload);
  });

  it("on_server_log_entrega_el_payload", async () => {
    mockIPC(() => undefined, { shouldMockEvents: true });
    const received: LogLine[] = [];
    const unlisten = await onServerLog((line) => received.push(line));
    const first: LogLine = { seq: 1, stream: "Stdout", text: "a" };

    await emit("server://log", first);
    unlisten();
    await emit("server://log", { seq: 2, stream: "Stderr", text: "b" });

    expect(received).toEqual([first]);
  });
});
