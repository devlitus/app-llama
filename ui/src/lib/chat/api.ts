import { Channel, invoke as tauriInvoke } from "@tauri-apps/api/core";
import { errorMessage, isErrorPayload } from "../errors";
import {
  CHAT_ERROR_KINDS,
  type ChatErrorKind,
  type ChatEvent,
  type ChatMessage,
  type SamplingOverride,
} from "./types";

export interface ChatChannel {
  onmessage: (event: ChatEvent) => void;
}

export interface ChatApi {
  send(
    requestId: number,
    systemPrompt: string,
    messages: ChatMessage[],
    sampling: SamplingOverride,
    onEvent: (event: ChatEvent) => void,
  ): Promise<void>;
  cancel(requestId: number): Promise<boolean>;
}

export interface ChatApiDeps {
  invoke: (command: string, args: Record<string, unknown>) => Promise<unknown>;
  createChannel: () => ChatChannel;
}

const productionDeps: ChatApiDeps = {
  invoke: tauriInvoke,
  createChannel: () => new Channel<ChatEvent>(),
};

/** Traduce el rechazo de `invoke` al mismo evento terminal que emite el canal. */
function isChatErrorKind(code: string): code is ChatErrorKind {
  return (CHAT_ERROR_KINDS as readonly string[]).includes(code);
}

function toErrorEvent(failure: unknown): ChatEvent {
  const kind = isErrorPayload(failure) && isChatErrorKind(failure.code) ? failure.code : "Ipc";
  return { type: "Error", kind, message: errorMessage(failure) };
}

export function createChatApi({ invoke, createChannel }: ChatApiDeps = productionDeps): ChatApi {
  return {
    async send(requestId, systemPrompt, messages, sampling, onEvent) {
      const channel = createChannel();
      channel.onmessage = onEvent;
      try {
        await invoke("chat_send", { requestId, systemPrompt, messages, sampling, onEvent: channel });
      } catch (failure) {
        onEvent(toErrorEvent(failure));
      }
    },
    async cancel(requestId) {
      return (await invoke("chat_cancel", { requestId })) === true;
    },
  };
}
