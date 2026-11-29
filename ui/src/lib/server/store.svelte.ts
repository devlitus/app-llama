import type { UnlistenFn } from "@tauri-apps/api/event";
import { onServerLog, onServerStatus, serverLogs, serverStatus } from "./api";
import type { LogLine, ServerState } from "./types";
import { appendLog, mergeLogs, LOG_CAPACITY } from "./view-model";

export class ServerStore {
  state = $state<ServerState>("Stopped");
  lines = $state<LogLine[]>([]);
  dropped = $state(0);

  private unlisteners: UnlistenFn[] = [];
  private generation = 0;
  private statusEventReceived = false;

  async start(): Promise<void> {
    this.stop();
    const generation = this.generation;
    this.statusEventReceived = false;
    this.lines = [];
    this.dropped = 0;
    const fresh = await Promise.all([
      onServerStatus((state) => this.applyStatus(state)),
      onServerLog((line) => this.append(line)),
    ]);
    if (this.generation !== generation) {
      fresh.forEach((unlisten) => unlisten());
      return;
    }
    this.unlisteners = fresh;
    const [state, logs] = await Promise.all([serverStatus(), serverLogs()]);
    if (this.generation !== generation) return;
    // Un evento de estado ya recibido es más reciente que el snapshot.
    if (!this.statusEventReceived) this.state = state;
    const hydrated = mergeLogs(logs, this.lines);
    this.lines = hydrated.lines;
    this.dropped = hydrated.dropped;
  }

  stop(): void {
    this.generation += 1;
    this.unlisteners.forEach((unlisten) => unlisten());
    this.unlisteners = [];
  }

  /** Vacía solo lo que se ve; el búfer del backend no se toca. */
  clearView(): void {
    this.lines = [];
    this.dropped = 0;
  }

  private applyStatus(state: ServerState): void {
    this.statusEventReceived = true;
    this.state = state;
    // El backend vacía su búfer al arrancar: la vista sigue a la ejecución nueva.
    if (typeof state === "object" && "Starting" in state) this.clearView();
  }

  private append(line: LogLine): void {
    const buffer = appendLog(this.lines, this.dropped, line, LOG_CAPACITY);
    this.lines = buffer.lines;
    this.dropped = buffer.dropped;
  }
}
