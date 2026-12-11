import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import {
  ACTION_LABELS,
  actionAriaLabel,
  runUnitCommand,
  visibleActionError,
} from "./unit-actions";

afterEach(clearMocks);

describe("unit-actions", () => {
  it("etiquetas_de_accion", () => {
    expect([
      ACTION_LABELS.pause,
      ACTION_LABELS.resume,
      ACTION_LABELS.cancel,
      ACTION_LABELS.retry,
      ACTION_LABELS.remove,
    ]).toEqual(["Pausar", "Reanudar", "Cancelar", "Reintentar", "Quitar"]);
  });

  it("aria_label_con_nombre", () => {
    expect(actionAriaLabel("resume", "modelo-Q4_K_M")).toBe("Reanudar modelo-Q4_K_M");
  });

  it("orden_invoca_su_comando", async () => {
    const calls: { cmd: string; args: unknown }[] = [];
    mockIPC((cmd, args) => {
      calls.push({ cmd, args });
    });

    const results = [
      await runUnitCommand("pause", 1),
      await runUnitCommand("resume", 1),
      await runUnitCommand("cancel", 1),
      await runUnitCommand("retry", 1),
    ];

    expect(results).toEqual([null, null, null, null]);
    expect(calls).toEqual([
      { cmd: "downloads_pause", args: { id: 1 } },
      { cmd: "downloads_resume", args: { id: 1 } },
      { cmd: "downloads_cancel", args: { id: 1 } },
      { cmd: "downloads_retry", args: { id: 1 } },
    ]);
  });

  it("orden_rechazada_devuelve_mensaje", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "Descarga desconocida" };
    });

    await expect(runUnitCommand("pause", 1)).resolves.toBe("Descarga desconocida");
  });

  it("error_de_orden_visible_solo_con_la_misma_version", () => {
    const error = { message: "X", version: 2 };

    expect(visibleActionError(error, 2)).toBe("X");
    expect(visibleActionError(error, 3)).toBeNull();
    expect(visibleActionError(null, 2)).toBeNull();
  });
});
