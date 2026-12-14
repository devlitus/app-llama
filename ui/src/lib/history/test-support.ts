import { vi } from "vitest";
import type { ChatApi } from "../chat/api";
import { ChatStore } from "../chat/store.svelte";
import { mockTauri, type Routes, type TauriMock } from "../library/test-support";
import { createHistoryApi } from "./api";
import { HistoryList } from "./list.svelte";
import type { ConversationDetail, ConversationSummary, HistoryStatus } from "./types";

export const AVAILABLE: HistoryStatus = { available: true, recovered: false };

export function summaryFixture(
  id: number,
  title = `Conversación ${id}`,
  updatedAt = Date.UTC(2026, 11, 14, 9, 5),
): ConversationSummary {
  return { id, title, model_file: null, created_at: updatedAt, updated_at: updatedAt };
}

export function detailFixture(id: number): ConversationDetail {
  return { ...summaryFixture(id), messages: [] };
}

export interface HistoryHarness {
  tauri: TauriMock;
  list: HistoryList;
  chat: ChatStore;
}

/** Lista y chat reales sobre un IPC simulado: los tests observan las llamadas `history_*`. */
export function historyHarness(routes: Routes = {}): HistoryHarness {
  const tauri = mockTauri({
    history_status: () => AVAILABLE,
    history_list: () => [],
    history_open: (args) => detailFixture(args.id as number),
    ...routes,
  });
  const api = createHistoryApi();
  const chatApi = { send: vi.fn(() => Promise.resolve()), cancel: vi.fn(() => Promise.resolve(true)) };
  const chat = new ChatStore({
    api: chatApi as unknown as ChatApi,
    schedule: (callback) => callback(),
    history: api,
  });
  return { tauri, list: new HistoryList(api), chat };
}
