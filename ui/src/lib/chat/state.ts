import type { ServerState } from "../server/types";
import type {
  ConversationDetail,
  ConversationSummary,
  StoredMessage,
} from "../history/types";
import type { ChatEvent, ChatMessage, Timings } from "./types";

export type MsgState =
  "complete" | "streaming" | "stopped" | "interrupted" | "error";

export interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning: string;
  state: MsgState;
  timings: Timings | null;
  finishReason: string | null;
  error?: string;
}

/** `null` en el estado significa que la conversación aún no se ha guardado. */
export interface SavedConversation {
  id: number;
  title: string;
  modelFile: string | null;
}

export interface ChatState {
  messages: Msg[];
  conversation: SavedConversation | null;
  status: "idle" | "generating";
  activeRequestId: number | null;
  nextRequestId: number;
  systemPrompt: string;
  contextUsed: number | null;
  temperature: number | null;
  maxTokens: number | null;
}

export type ChatAction =
  | { type: "send"; text: string }
  | { type: "event"; requestId: number; event: ChatEvent }
  | { type: "retry" }
  | { type: "setSystemPrompt"; text: string }
  | { type: "setTemperature"; value: number }
  | { type: "setMaxTokens"; value: number | null }
  | { type: "resetSampling" }
  | { type: "newConversation" }
  | { type: "load"; detail: ConversationDetail }
  | {
      type: "conversationSaved";
      requestId: number;
      summary: ConversationSummary;
    }
  | { type: "conversationRenamed"; summary: ConversationSummary };

export const initialState: ChatState = {
  messages: [],
  conversation: null,
  status: "idle",
  activeRequestId: null,
  nextRequestId: 0,
  systemPrompt: "",
  contextUsed: null,
  temperature: null,
  maxTokens: null,
};

const MIN_TEMPERATURE = 0;
const MAX_TEMPERATURE = 2;
const TEMPERATURE_STEPS_PER_UNIT = 20;

export function reduce(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "send":
      return send(state, action.text);
    case "event":
      return action.requestId === state.activeRequestId
        ? applyEvent(state, action.event)
        : state;
    case "retry":
      return retry(state);
    case "setSystemPrompt":
      return action.text === state.systemPrompt
        ? state
        : { ...state, systemPrompt: action.text };
    case "setTemperature":
      return { ...state, temperature: normalizeTemperature(action.value) };
    case "setMaxTokens":
      return { ...state, maxTokens: action.value };
    case "resetSampling":
      return { ...state, temperature: null, maxTokens: null };
    case "newConversation":
      return newConversation(state);
    case "load":
      return loadConversation(state, action.detail);
    case "conversationSaved":
      return conversationSaved(state, action.requestId, action.summary);
    case "conversationRenamed":
      return conversationRenamed(state, action.summary);
  }
}

const toSavedConversation = (
  summary: ConversationSummary,
): SavedConversation => ({
  id: summary.id,
  title: summary.title,
  modelFile: summary.model_file,
});

export function fromStored(message: StoredMessage): Msg {
  const msg: Msg = {
    id: `h${message.id}`,
    role: message.role === "user" ? "user" : "assistant",
    content: message.content,
    reasoning: message.reasoning,
    state: message.state,
    timings: message.timings,
    finishReason: message.finish_reason,
  };
  return message.error === null ? msg : { ...msg, error: message.error };
}

function lastContextUsed(messages: Msg[]): number | null {
  for (let index = messages.length - 1; index >= 0; index--) {
    const { role, state, timings } = messages[index];
    if (role === "assistant" && state === "complete" && timings !== null) {
      return tokensInContext(timings);
    }
  }
  return null;
}

/** No toca `nextRequestId` (un id nunca se reutiliza) ni los ajustes globales. */
function loadConversation(
  state: ChatState,
  detail: ConversationDetail,
): ChatState {
  const messages = detail.messages.map(fromStored);
  return {
    ...state,
    messages,
    conversation: toSavedConversation(detail),
    status: "idle",
    activeRequestId: null,
    contextUsed: lastContextUsed(messages),
  };
}

/** Ignora la respuesta tardía de una conversación ya abandonada. */
function conversationSaved(
  state: ChatState,
  requestId: number,
  summary: ConversationSummary,
): ChatState {
  const belongsToCurrent = state.messages.some(
    (msg) => msg.id === `${requestId}-user`,
  );
  return belongsToCurrent
    ? { ...state, conversation: toSavedConversation(summary) }
    : state;
}

function conversationRenamed(
  state: ChatState,
  summary: ConversationSummary,
): ChatState {
  return state.conversation?.id === summary.id
    ? {
        ...state,
        conversation: { ...state.conversation, title: summary.title },
      }
    : state;
}

function newConversation(state: ChatState): ChatState {
  const alreadyEmpty =
    state.messages.length === 0 &&
    state.conversation === null &&
    state.status === "idle" &&
    state.activeRequestId === null &&
    state.contextUsed === null;
  return alreadyEmpty
    ? state
    : {
        ...state,
        messages: [],
        conversation: null,
        status: "idle",
        activeRequestId: null,
        contextUsed: null,
      };
}

function normalizeTemperature(value: number): number {
  const rounded =
    Math.round(value * TEMPERATURE_STEPS_PER_UNIT) / TEMPERATURE_STEPS_PER_UNIT;
  return Math.min(MAX_TEMPERATURE, Math.max(MIN_TEMPERATURE, rounded));
}

function send(state: ChatState, text: string): ChatState {
  const content = text.trim();
  if (content === "" || state.status === "generating") {
    return state;
  }
  const requestId = state.nextRequestId;
  const user: Msg = {
    id: `${requestId}-user`,
    role: "user",
    content,
    reasoning: "",
    state: "complete",
    timings: null,
    finishReason: null,
  };
  const assistant: Msg = {
    id: `${requestId}-assistant`,
    role: "assistant",
    content: "",
    reasoning: "",
    state: "streaming",
    timings: null,
    finishReason: null,
  };
  return {
    ...state,
    messages: [...state.messages, user, assistant],
    status: "generating",
    activeRequestId: requestId,
    nextRequestId: requestId + 1,
  };
}

/** Descarta el turno fallido y lo reenvía: el historial enviado es el del intento original. */
function retry(state: ChatState): ChatState {
  const assistant = state.messages[state.messages.length - 1];
  const failed =
    assistant?.state === "error" || assistant?.state === "interrupted";
  if (state.status === "generating" || !failed) {
    return state;
  }
  const user = state.messages[state.messages.length - 2];
  return send(
    { ...state, messages: state.messages.slice(0, -2) },
    user.content,
  );
}

function applyEvent(state: ChatState, event: ChatEvent): ChatState {
  switch (event.type) {
    case "Delta":
      return updateAssistant(state, (msg) => ({
        ...msg,
        content: msg.content + event.content,
      }));
    case "Reasoning":
      return updateAssistant(state, (msg) => ({
        ...msg,
        reasoning: msg.reasoning + event.content,
      }));
    case "Done":
      return {
        ...finish(state, () => ({
          state: "complete",
          timings: event.timings,
          finishReason: event.finish_reason,
        })),
        contextUsed:
          event.timings === null
            ? state.contextUsed
            : tokensInContext(event.timings),
      };
    case "Cancelled":
      return finish(state, () => ({ state: "stopped" }));
    case "Error":
      return finish(state, (msg) => ({
        state: msg.content === "" ? "error" : "interrupted",
        error: event.message,
      }));
  }
}

function tokensInContext(timings: Timings): number {
  return timings.prompt_n + timings.cache_n + timings.predicted_n;
}

function updateAssistant(
  state: ChatState,
  update: (msg: Msg) => Msg,
): ChatState {
  const last = state.messages.length - 1;
  return {
    ...state,
    messages: state.messages.map((msg, index) =>
      index === last ? update(msg) : msg,
    ),
  };
}

/** Cierra la generación activa: el asistente en curso toma su estado final y el chat queda libre. */
function finish(
  state: ChatState,
  outcome: (
    msg: Msg,
  ) => Pick<Msg, "state"> &
    Partial<Pick<Msg, "error" | "timings" | "finishReason">>,
): ChatState {
  const closed = updateAssistant(state, (msg) => ({ ...msg, ...outcome(msg) }));
  return { ...closed, status: "idle", activeRequestId: null };
}

const SENDABLE_ASSISTANT_STATES: readonly MsgState[] = [
  "complete",
  "stopped",
  "interrupted",
];

/**
 * Mensajes del historial para `chat_send`: los turnos con respuesta aprovechable más el texto del
 * turno en curso. Nunca incluye `reasoning`.
 */
export function toRequestMessages(state: ChatState): ChatMessage[] {
  const request: ChatMessage[] = [];
  for (let index = 0; index + 1 < state.messages.length; index += 2) {
    const user = state.messages[index];
    const assistant = state.messages[index + 1];
    if (assistant.state === "streaming") {
      request.push({ role: user.role, content: user.content });
    } else if (
      SENDABLE_ASSISTANT_STATES.includes(assistant.state) &&
      assistant.content !== ""
    ) {
      request.push({ role: user.role, content: user.content });
      request.push({ role: assistant.role, content: assistant.content });
    }
  }
  return request;
}

export function canChat(server: ServerState): boolean {
  return typeof server === "object" && "Ready" in server;
}
