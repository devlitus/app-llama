import { createHistoryApi, type HistoryApi } from "../history/api";
import { historyList } from "../history/list.svelte";
import { TurnPersister, type SessionKey } from "../history/persister";
import type {
  ConversationDetail,
  ConversationSummary,
  TurnOutcome,
} from "../history/types";
import { createChatApi, type ChatApi } from "./api";
import { createDeltaBatcher } from "./batcher";
import {
  initialState,
  reduce,
  toRequestMessages,
  type ChatAction,
  type ChatState,
  type Msg,
} from "./state";
import type { ChatEvent } from "./types";

export interface ChatStoreDeps {
  api: ChatApi;
  schedule: (callback: () => void) => void;
  /** Sin historial el chat funciona igual, pero no se guarda nada. */
  history?: HistoryApi;
  onSaved?: (summary: ConversationSummary) => void;
}

const TERMINAL_EVENTS: readonly ChatEvent["type"][] = ["Done", "Cancelled", "Error"];

const assistantIdOf = (requestId: number): string => `${requestId}-assistant`;

function toOutcome(assistant: Msg): TurnOutcome {
  return {
    content: assistant.content,
    reasoning: assistant.reasoning,
    state: assistant.state,
    error: assistant.error ?? null,
    finish_reason: assistant.finishReason,
    timings: assistant.timings,
  };
}

function lastMessage(state: ChatState): Msg | undefined {
  return state.messages[state.messages.length - 1];
}

function isIntact(state: ChatState): boolean {
  return (
    state.conversation === null &&
    state.messages.length === 0 &&
    state.status === "idle"
  );
}

function mostRecent(
  conversations: ConversationSummary[],
): ConversationSummary | undefined {
  return conversations.reduce<ConversationSummary | undefined>(
    (latest, item) =>
      latest === undefined || item.updated_at > latest.updated_at ? item : latest,
    undefined,
  );
}

export class ChatStore {
  state = $state.raw<ChatState>(initialState);
  saveWarning = $state<string | null>(null);

  private readonly api: ChatApi;
  private readonly schedule: (callback: () => void) => void;
  private readonly history: HistoryApi | undefined;
  private readonly persister: TurnPersister | null;
  private session: SessionKey = 0;
  private defaultAttempted = false;
  private openToken = 0;

  constructor({ api, schedule, history, onSaved }: ChatStoreDeps) {
    this.api = api;
    this.schedule = schedule;
    this.history = history;
    this.persister = history
      ? new TurnPersister({
          api: history,
          onFailure: (message) => {
            this.saveWarning = message;
          },
          onTurnStarted: (requestId, started) => {
            this.dispatch({
              type: "conversationSaved",
              requestId,
              summary: started.conversation,
            });
            onSaved?.(started.conversation);
          },
        })
      : null;
    this.session = this.persister?.newSession(null) ?? 0;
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
    this.openToken++;
    this.leaveConversation();
    this.dispatch({ type: "newConversation" });
    this.startSession(null);
  }

  /** Si `history_open` falla, el rechazo se propaga y el estado no cambia. */
  async open(id: number): Promise<void> {
    if (!this.history) return;
    // Se incrementa también al volver a la abierta: gana el último clic sobre cualquier apertura pendiente.
    const token = ++this.openToken;
    if (this.state.conversation?.id === id) return;
    await this.load(id, token, false);
  }

  /**
   * Solo la primera vez y con el chat intacto: no sustituye una conversación en curso.
   * Si el chat deja de estar intacto mientras llegan las respuestas, no carga nada y
   * un clic posterior con el chat vacío sí abre la más reciente.
   */
  async openDefault(): Promise<void> {
    if (!this.history || this.defaultAttempted || !isIntact(this.state)) return;
    this.defaultAttempted = true;
    const token = ++this.openToken;
    try {
      const latest = mostRecent(await this.history.list());
      if (latest && isIntact(this.state)) await this.load(latest.id, token, true);
    } catch {
      // El fallo de la lista ya lo muestra el desplegable; el chat sigue vacío.
    }
  }

  /** Una apertura queda obsoleta si el usuario cambió de conversación mientras esperaba. */
  private async load(id: number, token: number, onlyIfIntact: boolean): Promise<void> {
    if (!this.history) return;
    // Lo ya encolado (finish, parcial stopped) debe estar escrito antes de leer.
    await this.persister?.idle();
    const detail = await this.history.open(id);
    if (token !== this.openToken) return;
    if (onlyIfIntact && !isIntact(this.state)) return;
    this.leaveConversation();
    this.dispatch({ type: "load", detail });
    this.startSession(detail.id);
    this.registerLoadedTurns(detail);
  }

  conversationDeleted(id: number): void {
    if (this.state.conversation?.id === id) this.newConversation();
  }

  conversationRenamed(summary: ConversationSummary): void {
    this.dispatch({ type: "conversationRenamed", summary });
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
    this.openToken++;
    const requestId = this.state.activeRequestId;
    if (requestId === null) return;
    if (action.type === "retry") this.discardFailedTurn(before);
    this.beginTurn(requestId);
    const { systemPrompt, temperature, maxTokens } = this.state;
    const messages = toRequestMessages(this.state);
    // Un agrupador por petición: sus eventos pendientes quedan atados a su id.
    const batcher = createDeltaBatcher(this.schedule, (events) =>
      this.applyEvents(requestId, events),
    );
    const sampling = { temperature, max_tokens: maxTokens };
    void this.api.send(requestId, systemPrompt, messages, sampling, (event) => batcher.push(event));
  }

  private discardFailedTurn(before: ChatState): void {
    const failed = lastMessage(before);
    if (failed) this.persister?.discardTurn(failed.id);
  }

  private beginTurn(requestId: number): void {
    const user = this.state.messages[this.state.messages.length - 2];
    this.persister?.beginTurn(
      this.session,
      requestId,
      assistantIdOf(requestId),
      user.content,
    );
  }

  private cancelActive(): void {
    const requestId = this.state.activeRequestId;
    if (requestId === null) return;
    // Un rechazo no aporta nada: el estado sigue el ciclo de eventos del canal.
    this.api.cancel(requestId).catch(() => undefined);
  }

  /** Guarda el parcial de la respuesta en curso, que ya no recibirá su evento final. */
  private leaveConversation(): void {
    const assistant = lastMessage(this.state);
    if (assistant?.state === "streaming") {
      this.persister?.finishTurn(assistant.id, {
        ...toOutcome(assistant),
        state: "stopped",
      });
    }
    this.cancelActive();
  }

  private startSession(conversationId: number | null): void {
    this.saveWarning = null;
    this.session = this.persister?.newSession(conversationId) ?? 0;
  }

  private registerLoadedTurns(detail: ConversationDetail): void {
    for (const message of detail.messages) {
      if (message.role === "assistant") {
        this.persister?.registerLoadedTurn(this.session, `h${message.id}`, message.id);
      }
    }
  }

  private applyEvents(requestId: number, events: ChatEvent[]): void {
    for (const event of events) {
      const before = this.state;
      this.dispatch({ type: "event", requestId, event });
      if (this.state !== before && TERMINAL_EVENTS.includes(event.type)) {
        this.saveFinishedTurn();
      }
    }
  }

  private saveFinishedTurn(): void {
    const assistant = lastMessage(this.state);
    if (assistant) this.persister?.finishTurn(assistant.id, toOutcome(assistant));
  }

  private dispatch(action: ChatAction): void {
    this.state = reduce(this.state, action);
  }
}

export const chatStore = new ChatStore({
  api: createChatApi(),
  schedule: (callback) => requestAnimationFrame(callback),
  history: createHistoryApi(),
  onSaved: (summary) => historyList.upsert(summary),
});
