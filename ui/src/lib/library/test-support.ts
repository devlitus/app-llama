import { mockIPC } from "@tauri-apps/api/mocks";
import type { GgufSummary, LibraryEntry } from "./types";

export type Args = Record<string, unknown>;
export type Routes = Record<string, (args: Args) => unknown>;

export interface Call {
  cmd: string;
  args: Args;
}

export interface TauriMock {
  calls: Call[];
  callsTo(cmd: string): Call[];
  emit(event: string, payload: unknown): void;
  activeListeners(event: string): number;
}

interface TauriInternals {
  runCallback(id: number, data: unknown): void;
}

function internals(): TauriInternals {
  return (window as unknown as { __TAURI_INTERNALS__: TauriInternals }).__TAURI_INTERNALS__;
}

interface Listener {
  event: string;
  handler: number;
}

/**
 * Simula el IPC de Tauri con una tabla de comandos y registra los oyentes de eventos reales
 * (`listen` / `unlisten`), de modo que un test puede comprobar que se liberan de verdad.
 * Un comando sin ruta responde `undefined`.
 */
export function mockTauri(routes: Routes): TauriMock {
  const calls: Call[] = [];
  const listeners = new Map<number, Listener>();
  let nextListenerId = 1;

  mockIPC((cmd, payload) => {
    const args = (payload ?? {}) as Args;
    if (cmd === "plugin:event|listen") {
      const id = nextListenerId;
      nextListenerId += 1;
      listeners.set(id, { event: args.event as string, handler: args.handler as number });
      return id;
    }
    if (cmd === "plugin:event|unlisten") {
      listeners.delete(args.eventId as number);
      return undefined;
    }
    calls.push({ cmd, args });
    return routes[cmd]?.(args);
  });

  return {
    calls,
    callsTo: (cmd) => calls.filter((call) => call.cmd === cmd),
    emit: (event, payload) => {
      for (const [id, listener] of [...listeners]) {
        if (listener.event === event) internals().runCallback(listener.handler, { event, id, payload });
      }
    },
    activeListeners: (event) => [...listeners.values()].filter((listener) => listener.event === event).length,
  };
}

/** Deja que las promesas pendientes del mock (p. ej. un `listen`) se resuelvan en microtareas. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
}

export function summaryFixture(overrides: Partial<GgufSummary> = {}): GgufSummary {
  return {
    version: 3,
    architecture: "llama",
    name: "Mistral 7B Instruct",
    context_length: 4096,
    block_count: 32,
    parameter_count: 7_241_732_096,
    size_label: "7B",
    quantization: "Q4_K_M",
    chat_template: "{% for m in messages %}{{ m.content }}{% endfor %}",
    split: null,
    tensor_count: 291,
    ...overrides,
  };
}

export function entryFixture(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    id: "C:\\models\\mistral-7b-Q4_K_M.gguf",
    display_name: "mistral-7b-Q4_K_M",
    origin: "Local",
    files: ["C:\\models\\mistral-7b-Q4_K_M.gguf"],
    total_bytes: 4_402_341_478,
    shards: 3,
    summary: summaryFixture(),
    status: "Ready",
    ...overrides,
  };
}
