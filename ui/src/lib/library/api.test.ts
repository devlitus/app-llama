import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import type { ErrorPayload } from "../errors";
import { libraryList, onImportProgress } from "./api";
import type { ImportProgressDto } from "./types";

afterEach(clearMocks);

describe("api de la biblioteca", () => {
  it("library_list_invoca_el_comando", async () => {
    const calls: [string, unknown][] = [];
    mockIPC((cmd, args) => {
      calls.push([cmd, args]);
      return [];
    });

    await expect(libraryList()).resolves.toEqual([]);
    expect(calls).toEqual([["library_list", {}]]);
  });

  it("library_api_propaga_error", async () => {
    const payload: ErrorPayload = { code: "Io", message: "Error de acceso al disco" };
    mockIPC(() => Promise.reject(payload));

    await expect(libraryList()).rejects.toBe(payload);
  });

  it("import_progress_entrega_el_payload", async () => {
    mockIPC(() => undefined, { shouldMockEvents: true });
    const received: ImportProgressDto[] = [];
    const unlisten = await onImportProgress((progress) => received.push(progress));

    await emit("library://import-progress", { copied: 50, total: 100 });
    unlisten();
    await emit("library://import-progress", { copied: 100, total: 100 });

    expect(received).toEqual([{ copied: 50, total: 100 }]);
  });
});
