import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import type { ErrorPayload } from "../errors";
import {
  confirmDelete,
  libraryDelete,
  libraryImport,
  libraryList,
  libraryModelsDir,
  libraryReveal,
  librarySetModelsDir,
  onImportProgress,
  pickGgufFile,
  pickModelsDirectory,
} from "./api";
import { mockTauri } from "./test-support";
import type { ImportProgressDto, ModelsDirDto } from "./types";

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

  it("library_delete_pasa_el_id", async () => {
    const tauri = mockTauri({ library_delete: () => null });

    await libraryDelete("C:\\m\\a.gguf");

    expect(tauri.calls).toEqual([{ cmd: "library_delete", args: { id: "C:\\m\\a.gguf" } }]);
  });

  it("library_reveal_solo_pasa_el_id", async () => {
    const tauri = mockTauri({ library_reveal: () => null });

    await libraryReveal("C:\\m\\a.gguf");

    expect(tauri.calls).toEqual([{ cmd: "library_reveal", args: { id: "C:\\m\\a.gguf" } }]);
  });

  it("library_models_dir_devuelve_el_dto", async () => {
    const dto: ModelsDirDto = { path: "C:\\m", is_default: true };
    mockTauri({ library_models_dir: () => dto });

    await expect(libraryModelsDir()).resolves.toEqual(dto);
  });

  it("library_set_models_dir_pasa_la_ruta", async () => {
    const dto: ModelsDirDto = { path: "D:\\x", is_default: false };
    const tauri = mockTauri({ library_set_models_dir: () => dto });

    await expect(librarySetModelsDir("D:\\x")).resolves.toEqual(dto);
    expect(tauri.calls).toEqual([{ cmd: "library_set_models_dir", args: { path: "D:\\x" } }]);
  });

  it("library_import_pasa_ruta_y_modo", async () => {
    const tauri = mockTauri({ library_import: () => null });

    await libraryImport("D:\\x\\m.gguf", "reference");

    expect(tauri.calls).toEqual([
      { cmd: "library_import", args: { path: "D:\\x\\m.gguf", mode: "reference" } },
    ]);
  });

  it("confirm_delete_devuelve_true_solo_si_se_acepta", async () => {
    mockTauri({ "plugin:dialog|message": () => "Borrar" });
    await expect(confirmDelete("¿Borrar?")).resolves.toBe(true);

    mockTauri({ "plugin:dialog|message": () => "Cancelar" });
    await expect(confirmDelete("¿Borrar?")).resolves.toBe(false);
  });

  it("confirm_delete_envia_mensaje_y_botones_en_espanol", async () => {
    const tauri = mockTauri({ "plugin:dialog|message": () => "Cancelar" });

    await confirmDelete("¿Borrar?");

    expect(tauri.calls).toEqual([
      {
        cmd: "plugin:dialog|message",
        args: {
          message: "¿Borrar?",
          title: "Borrar modelo",
          kind: "warning",
          buttons: { OkCancelCustom: ["Borrar", "Cancelar"] },
        },
      },
    ]);
  });

  it("pick_models_directory_pide_una_carpeta", async () => {
    const tauri = mockTauri({ "plugin:dialog|open": () => "D:\\x" });

    await expect(pickModelsDirectory()).resolves.toBe("D:\\x");
    expect(tauri.calls[0].args).toEqual({ options: { directory: true, multiple: false } });
  });

  it("pick_gguf_file_filtra_por_gguf", async () => {
    const tauri = mockTauri({ "plugin:dialog|open": () => null });

    await expect(pickGgufFile()).resolves.toBeNull();
    expect(tauri.calls[0].args).toEqual({
      options: { directory: false, multiple: false, filters: [{ name: "GGUF", extensions: ["gguf"] }] },
    });
  });
});
