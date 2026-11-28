import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { ask, open } from "@tauri-apps/plugin-dialog";
import type { ImportMode, ImportProgressDto, LibraryEntry, ModelsDirDto } from "./types";

const IMPORT_PROGRESS_EVENT = "library://import-progress";

export function libraryList(): Promise<LibraryEntry[]> {
  return invoke<LibraryEntry[]>("library_list");
}

export function libraryDelete(id: string): Promise<void> {
  return invoke<void>("library_delete", { id });
}

// Solo el id: el backend resuelve la ruta, la UI nunca pide abrir una ruta suelta.
export function libraryReveal(id: string): Promise<void> {
  return invoke<void>("library_reveal", { id });
}

export function libraryModelsDir(): Promise<ModelsDirDto> {
  return invoke<ModelsDirDto>("library_models_dir");
}

export function librarySetModelsDir(path: string): Promise<ModelsDirDto> {
  return invoke<ModelsDirDto>("library_set_models_dir", { path });
}

export function libraryImport(path: string, mode: ImportMode): Promise<void> {
  return invoke<void>("library_import", { path, mode });
}

export function onImportProgress(
  handler: (progress: ImportProgressDto) => void,
): Promise<UnlistenFn> {
  return listen<ImportProgressDto>(IMPORT_PROGRESS_EVENT, (event) => handler(event.payload));
}

const DELETE_OK = "Borrar";

export function confirmDelete(message: string): Promise<boolean> {
  return ask(message, {
    title: "Borrar modelo",
    kind: "warning",
    okLabel: DELETE_OK,
    cancelLabel: "Cancelar",
  });
}

/** `null` si el usuario cierra el diálogo sin elegir. */
export function pickModelsDirectory(): Promise<string | null> {
  return open({ directory: true, multiple: false });
}

/** `null` si el usuario cierra el diálogo sin elegir. */
export function pickGgufFile(): Promise<string | null> {
  return open({
    directory: false,
    multiple: false,
    filters: [{ name: "GGUF", extensions: ["gguf"] }],
  });
}
