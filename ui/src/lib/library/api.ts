import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ImportProgressDto, LibraryEntry } from "./types";

const IMPORT_PROGRESS_EVENT = "library://import-progress";

export function libraryList(): Promise<LibraryEntry[]> {
  return invoke<LibraryEntry[]>("library_list");
}

export function onImportProgress(
  handler: (progress: ImportProgressDto) => void,
): Promise<UnlistenFn> {
  return listen<ImportProgressDto>(IMPORT_PROGRESS_EVENT, (event) => handler(event.payload));
}
