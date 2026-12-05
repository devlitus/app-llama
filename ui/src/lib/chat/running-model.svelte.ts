import { serverRunning } from "../server/api";
import type { RunningServerInfo, ServerState } from "../server/types";

type FetchRunning = () => Promise<RunningServerInfo | null>;

function hasModelLoading(state: ServerState): boolean {
  return typeof state === "object" && ("Starting" in state || "Ready" in state);
}

/** Fichero del modelo con el que corre el servidor; `null` si no hay servidor o no se pudo consultar. */
export class RunningModel {
  info = $state<RunningServerInfo | null>(null);

  private latestRequest = 0;

  constructor(private readonly fetchInfo: FetchRunning = serverRunning) {}

  sync(state: ServerState): void {
    this.latestRequest += 1;
    if (hasModelLoading(state)) {
      void this.load(this.latestRequest);
    } else {
      this.info = null;
    }
  }

  // Solo la última consulta actualiza `info`: una respuesta tardía no pisa a la actual.
  private async load(request: number): Promise<void> {
    try {
      const info = await this.fetchInfo();
      if (request === this.latestRequest) this.info = info;
    } catch {
      // La píldora de estado ya informa del fallo; aquí solo se descarta el nombre.
      if (request === this.latestRequest) this.info = null;
    }
  }
}
