import { createChatApi, type ChatApi } from "./api";
import { createDeltaBatcher } from "./batcher";
import { initialState, reduce, toRequestMessages, type ChatAction, type ChatState } from "./state";
import type { ChatEvent } from "./types";

export interface ChatStoreDeps {
  api: ChatApi;
  schedule: (callback: () => void) => void;
}

export class ChatStore {
  state = $state.raw<ChatState>(initialState);

  private readonly api: ChatApi;
  private readonly schedule: (callback: () => void) => void;

  constructor({ api, schedule }: ChatStoreDeps) {
    this.api = api;
    this.schedule = schedule;
  }

  send(text: string): void {
    this.startRequest({ type: "send", text });
  }

  retry(): void {
    this.startRequest({ type: "retry" });
  }

  /** No cambia el estado: lo cambia el `Cancelled` que llega por el canal. */
  stop(): void {
    this.cancelActive();
  }

  newConversation(): void {
    this.cancelActive();
    this.dispatch({ type: "newConversation" });
  }

  setSystemPrompt(text: string): void {
    this.dispatch({ type: "setSystemPrompt", text });
  }

  setTemperature(value: number): void {
    this.dispatch({ type: "setTemperature", value });
  }

  setMaxTokens(value: number | null): void {
    this.dispatch({ type: "setMaxTokens", value });
  }

  resetSampling(): void {
    this.dispatch({ type: "resetSampling" });
  }

  private startRequest(action: ChatAction): void {
    const before = this.state;
    this.dispatch(action);
    // El reducer devuelve el mismo estado cuando ignora la acción (texto vacío, ya generando o sin fallo).
    if (this.state === before) return;
    const requestId = this.state.activeRequestId;
    if (requestId === null) return;
    const { systemPrompt, temperature, maxTokens } = this.state;
    const messages = toRequestMessages(this.state);
    // Un agrupador por petición: sus eventos pendientes quedan atados a su id.
    const batcher = createDeltaBatcher(this.schedule, (events) =>
      this.applyEvents(requestId, events),
    );
    const sampling = { temperature, max_tokens: maxTokens };
    void this.api.send(requestId, systemPrompt, messages, sampling, (event) => batcher.push(event));
  }

  private cancelActive(): void {
    const requestId = this.state.activeRequestId;
    if (requestId === null) return;
    // Un rechazo no aporta nada: el estado sigue el ciclo de eventos del canal.
    this.api.cancel(requestId).catch(() => undefined);
  }

  private applyEvents(requestId: number, events: ChatEvent[]): void {
    for (const event of events) {
      this.dispatch({ type: "event", requestId, event });
    }
  }

  private dispatch(action: ChatAction): void {
    this.state = reduce(this.state, action);
  }
}

export const chatStore = new ChatStore({
  api: createChatApi(),
  schedule: (callback) => requestAnimationFrame(callback),
});
