import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { FieldError, LogLine, LogsDto, ModelProfile, RunningServerInfo, ServerState } from "./types";

const STATUS_EVENT = "server://status";
const LOG_EVENT = "server://log";

export function profileGet(modelId: string): Promise<ModelProfile> {
  return invoke<ModelProfile>("profile_get", { modelId });
}

/** Lista vacía si el perfil se guardó; si no, los campos inválidos. */
export function profileSave(modelId: string, profile: ModelProfile): Promise<FieldError[]> {
  return invoke<FieldError[]>("profile_save", { modelId, profile });
}

export function profileReset(modelId: string): Promise<ModelProfile> {
  return invoke<ModelProfile>("profile_reset", { modelId });
}

export function serverStart(modelId: string): Promise<void> {
  return invoke<void>("server_start", { modelId });
}

export function serverStop(): Promise<void> {
  return invoke<void>("server_stop");
}

export function serverStatus(): Promise<ServerState> {
  return invoke<ServerState>("server_status");
}

export function serverRunning(): Promise<RunningServerInfo | null> {
  return invoke<RunningServerInfo | null>("server_running");
}

export function serverLogs(): Promise<LogsDto> {
  return invoke<LogsDto>("server_logs");
}

export function onServerStatus(handler: (state: ServerState) => void): Promise<UnlistenFn> {
  return listen<ServerState>(STATUS_EVENT, (event) => handler(event.payload));
}

export function onServerLog(handler: (line: LogLine) => void): Promise<UnlistenFn> {
  return listen<LogLine>(LOG_EVENT, (event) => handler(event.payload));
}
