import { Channel, invoke as tauriInvoke } from "@tauri-apps/api/core";
import { errorMessage, isErrorPayload } from "../errors";
import type { ChatErrorKind, ChatEvent, ChatMessage, SamplingOverride } from "./types";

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
function toErrorEvent(failure: unknown): ChatEvent {
  const kind = isErrorPayload(failure) ? (failure.code as ChatErrorKind) : "Ipc";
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
    cancel(requestId) {
      return invoke("chat_cancel", { requestId }) as Promise<boolean>;
    },
  };
}
