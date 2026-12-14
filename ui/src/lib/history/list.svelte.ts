import { errorMessage } from "../errors";
import { createHistoryApi, type HistoryApi } from "./api";
import type { ConversationSummary, HistoryStatus } from "./types";

export type HistoryListStatus = "idle" | "loading" | "error";

/** Lista compartida por la barra lateral y la vista de chat. */
export class HistoryList {
  status = $state<HistoryListStatus>("idle");
  conversations = $state.raw<readonly ConversationSummary[]>([]);
  error = $state<string | null>(null);
  availability = $state.raw<HistoryStatus | null>(null);

  private readonly api: HistoryApi;
  private latestRefresh = 0;

  constructor(api: HistoryApi) {
    this.api = api;
  }

  async refresh(): Promise<void> {
    const refresh = ++this.latestRefresh;
    this.status = "loading";
    try {
      const availability = await this.api.status();
      const conversations = availability.available ? await this.api.list() : [];
      if (refresh !== this.latestRefresh) return;
      this.availability = availability;
      this.conversations = conversations;
      this.error = null;
      this.status = "idle";
    } catch (error) {
      if (refresh !== this.latestRefresh) return;
      this.error = errorMessage(error);
      this.status = "error";
    }
  }

  upsert(summary: ConversationSummary): void {
    this.conversations = [
      summary,
      ...this.conversations.filter(({ id }) => id !== summary.id),
    ];
  }

  async rename(id: number, title: string): Promise<void> {
    const renamed = await this.api.rename(id, title);
    this.conversations = this.conversations.map((item) =>
      item.id === id ? renamed : item,
    );
  }

  async remove(id: number): Promise<void> {
    await this.api.remove(id);
    this.conversations = this.conversations.filter((item) => item.id !== id);
  }
}

export const historyList = new HistoryList(createHistoryApi());
