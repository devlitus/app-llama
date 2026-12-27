import { fireEvent, render, screen } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import QueueItem from "./QueueItem.svelte";
import type { UnitView } from "./store.svelte";
import type { UnitState } from "./types";

afterEach(clearMocks);

const TOTAL = 4_831_838_208;
const NAME = "modelo-Q4_K_M";

function unit(state: UnitState, overrides: Partial<UnitView> = {}): UnitView {
  return {
    id: 1,
    version: 1,
    repo_id: "ana/modelo-GGUF",
    revision: "9217aaaa",
    display_name: NAME,
    state,
    total_bytes: TOTAL,
    files: [],
    ...overrides,
  };
}

function verifying(): UnitView {
  return unit("Verifying", {
    progress: {
      phase: "Verify",
      download: {
        downloaded_bytes: TOTAL,
        total_bytes: TOTAL,
        bytes_per_sec: 0,
        eta_secs: null,
      },
      verify: {
        downloaded_bytes: 580,
        total_bytes: 1000,
        bytes_per_sec: 100,
        eta_secs: 4,
      },
    },
  });
}

function paused(): UnitView {
  return unit("Paused", {
    files: [
      {
        relative_path: "modelo-Q4_K_M.gguf",
        size: 1_073_741_824,
        status: "Verified",
      },
    ],
  });
}

function buttonNames(): string[] {
  return screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? "");
}

describe("QueueItem", () => {
  it("cola_verificando", () => {
    render(QueueItem, { unit: verifying() });

    expect(screen.getByText("Verificando · 58 %")).toHaveClass(
      "status-success",
    );
    const bar = screen.getByRole("progressbar", {
      name: "Verificación",
    }) as HTMLProgressElement;
    expect(bar.value).toBe(580);
    expect(buttonNames()).toEqual(["Cancelar modelo-Q4_K_M"]);
  });

  it("cola_en_pausa", () => {
    render(QueueItem, { unit: paused() });

    expect(screen.getByText("En pausa · 1,0 GiB de 4,5 GiB")).toHaveClass(
      "status-warning",
    );
    const bar = screen.getByRole("progressbar", {
      name: "Descarga",
    }) as HTMLProgressElement;
    expect(bar.value).toBe(1_073_741_824);
    expect(bar.max).toBe(TOTAL);
    expect(buttonNames()).toEqual([
      "Reanudar modelo-Q4_K_M",
      "Cancelar modelo-Q4_K_M",
    ]);
  });

  it("cola_en_cola_sin_barra", () => {
    render(QueueItem, { unit: unit("Queued") });

    expect(screen.getByText("En cola · 4,5 GiB")).toHaveClass("status-muted");
    expect(screen.queryAllByRole("progressbar")).toHaveLength(0);
    expect(buttonNames()).toEqual([
      "Pausar modelo-Q4_K_M",
      "Cancelar modelo-Q4_K_M",
    ]);
  });

  it("cola_reanudar_invoca", async () => {
    const calls: { cmd: string; args: unknown }[] = [];
    mockIPC((cmd, args) => {
      calls.push({ cmd, args });
    });
    render(QueueItem, { unit: paused() });

    await fireEvent.click(
      screen.getByRole("button", { name: "Reanudar modelo-Q4_K_M" }),
    );

    expect(calls).toEqual([{ cmd: "downloads_resume", args: { id: 1 } }]);
  });

  it("cola_error_de_orden", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "Descarga desconocida" };
    });
    render(QueueItem, { unit: paused() });

    await fireEvent.click(
      screen.getByRole("button", { name: "Reanudar modelo-Q4_K_M" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Descarga desconocida",
    );
  });

  it("error_de_orden_desaparece_con_snapshot_nuevo", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "X" };
    });
    const { rerender } = render(QueueItem, { unit: unit("Queued") });

    await fireEvent.click(screen.getByRole("button", { name: "Pausar modelo-Q4_K_M" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("X");

    await rerender({ unit: unit("Queued", { version: 2 }) });

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("cola_iconos_ocultos", () => {
    const { container } = render(QueueItem, { unit: paused() });

    const icons = Array.from(container.querySelectorAll("svg"));
    expect(icons).toHaveLength(2);
    for (const icon of icons) {
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("cola_sin_style", () => {
    const { container } = render(QueueItem, { unit: verifying() });

    expect(container.querySelector("[style]")).toBeNull();
  });
});
