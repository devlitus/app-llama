import { errorMessage } from "../errors";
import { downloadsCancel, downloadsPause, downloadsResume, downloadsRetry } from "./api";
import type { UnitAction } from "./store.svelte";
import type { DownloadId } from "./types";

export const ACTION_LABELS: Record<UnitAction, string> = {
  pause: "Pausar",
  resume: "Reanudar",
  cancel: "Cancelar",
  retry: "Reintentar",
  remove: "Quitar",
};

const COMMANDS: Record<Exclude<UnitAction, "remove">, (id: DownloadId) => Promise<void>> = {
  pause: downloadsPause,
  resume: downloadsResume,
  cancel: downloadsCancel,
  retry: downloadsRetry,
};

export function actionAriaLabel(action: UnitAction, name: string): string {
  return `${ACTION_LABELS[action]} ${name}`;
}

/** Devuelve `null` si la orden va bien o el mensaje de error si falla. */
export async function runUnitCommand(
  action: Exclude<UnitAction, "remove">,
  id: DownloadId,
): Promise<string | null> {
  try {
    await COMMANDS[action](id);
    return null;
  } catch (error) {
    return errorMessage(error);
  }
}
