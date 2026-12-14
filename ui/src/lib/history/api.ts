import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type {
  ConversationDetail,
  ConversationSummary,
  HistoryStatus,
  TurnOutcome,
  TurnStarted,
} from "./types";

export interface HistoryApi {
  status(): Promise<HistoryStatus>;
  list(): Promise<ConversationSummary[]>;
  open(id: number): Promise<ConversationDetail>;
  startTurn(conversationId: number | null, userContent: string): Promise<TurnStarted>;
  finishTurn(assistantMessageId: number, outcome: TurnOutcome): Promise<void>;
  discardTurn(assistantMessageId: number): Promise<void>;
  rename(id: number, title: string): Promise<ConversationSummary>;
  remove(id: number): Promise<void>;
}

export interface HistoryApiDeps {
  invoke: (command: string, args: Record<string, unknown>) => Promise<unknown>;
}

const productionDeps: HistoryApiDeps = { invoke: tauriInvoke };

/** Los rechazos de `invoke` (un `ErrorPayload`) se propagan tal cual: decide quien llama. */
export function createHistoryApi({ invoke }: HistoryApiDeps = productionDeps): HistoryApi {
  return {
    status: () => invoke("history_status", {}) as Promise<HistoryStatus>,
    list: () => invoke("history_list", {}) as Promise<ConversationSummary[]>,
    open: (id) => invoke("history_open", { id }) as Promise<ConversationDetail>,
    startTurn: (conversationId, userContent) =>
      invoke("history_start_turn", { conversationId, userContent }) as Promise<TurnStarted>,
    finishTurn: async (assistantMessageId, outcome) => {
      await invoke("history_finish_turn", { assistantMessageId, outcome });
    },
    discardTurn: async (assistantMessageId) => {
      await invoke("history_discard_turn", { assistantMessageId });
    },
    rename: (id, title) =>
      invoke("history_rename", { id, title }) as Promise<ConversationSummary>,
    remove: async (id) => {
      await invoke("history_delete", { id });
    },
  };
}
