import type { ChatEvent } from "./types";

type StreamedText = Extract<ChatEvent, { type: "Delta" | "Reasoning" }>;

export interface DeltaBatcher {
  push(event: ChatEvent): void;
}

function isStreamedText(event: ChatEvent): event is StreamedText {
  return event.type === "Delta" || event.type === "Reasoning";
}

/** Fusiona en el último evento pendiente si es del mismo tipo; si no, lo añade. */
function appendEvent(pending: ChatEvent[], event: StreamedText): void {
  const last = pending[pending.length - 1];
  if (last !== undefined && last.type === event.type && isStreamedText(last)) {
    pending[pending.length - 1] = { ...last, content: last.content + event.content };
  } else {
    pending.push(event);
  }
}

/**
 * Agrupa los trozos de texto para entregar como mucho un lote por frame. Un evento
 * terminal vacía lo pendiente de forma síncrona y conserva el orden.
 */
export function createDeltaBatcher(
  schedule: (callback: () => void) => void,
  flush: (events: ChatEvent[]) => void,
): DeltaBatcher {
  let pending: ChatEvent[] = [];
  let scheduled = false;

  function drain(trailing: ChatEvent[]): void {
    const events = [...pending, ...trailing];
    pending = [];
    if (events.length > 0) {
      flush(events);
    }
  }

  function onFrame(): void {
    scheduled = false;
    drain([]);
  }

  return {
    push(event) {
      if (!isStreamedText(event)) {
        drain([event]);
        return;
      }
      appendEvent(pending, event);
      if (!scheduled) {
        scheduled = true;
        schedule(onFrame);
      }
    },
  };
}
