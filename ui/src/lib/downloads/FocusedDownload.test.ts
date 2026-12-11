import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import FocusedDownload from "./FocusedDownload.svelte";
import type { UnitView } from "./store.svelte";
import type { UnitState } from "./types";

afterEach(clearMocks);

const TOTAL = 4_831_838_208;

function unit(state: UnitState, overrides: Partial<UnitView> = {}): UnitView {
  return {
    id: 1,
    version: 1,
    repo_id: "ana/modelo-GGUF",
    revision: "9217aaaa",
    display_name: "modelo-Q4_K_M",
    state,
    total_bytes: TOTAL,
    files: [],
    ...overrides,
  };
}

function downloading(): UnitView {
  return unit("Downloading", {
    progress: {
      phase: "Download",
      download: {
        downloaded_bytes: 1_288_490_189,
        total_bytes: TOTAL,
        bytes_per_sec: 12_897_485,
        eta_secs: 200,
      },
    },
  });
}

function verifyingByPhase(): UnitView {
  return unit("Downloading", {
    progress: {
      phase: "Verify",
      download: { downloaded_bytes: TOTAL, total_bytes: TOTAL, bytes_per_sec: 0, eta_secs: null },
      verify: {
        downloaded_bytes: 0,
        total_bytes: TOTAL,
        bytes_per_sec: 1_610_612_736,
        eta_secs: 3,
      },
    },
  });
}

function bars(): HTMLProgressElement[] {
  return screen.queryAllByRole("progressbar") as HTMLProgressElement[];
}

function buttonNames(): (string | undefined)[] {
  return screen.getAllByRole("button").map((button) => button.textContent?.trim());
}

describe("FocusedDownload", () => {
  it("foco_descargando", () => {
    render(FocusedDownload, { unit: downloading() });

    expect(screen.getByText("Descargando ahora")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("modelo-Q4_K_M");
    expect(screen.getByText("26 %")).toBeInTheDocument();
    expect(screen.getByText("1,2 GiB de 4,5 GiB")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Descarga" }) as HTMLProgressElement;
    expect(bar.value).toBe(1_288_490_189);
    expect(bar.max).toBe(TOTAL);
    expect(buttonNames()).toEqual(["Pausar", "Cancelar"]);
  });

  it("foco_fases_descargando", () => {
    render(FocusedDownload, { unit: downloading() });

    const steps = within(screen.getByRole("list", { name: "Fases" })).getAllByRole("listitem");
    expect(steps).toHaveLength(3);
    expect(steps.map((step) => step.getAttribute("aria-current"))).toEqual(["step", null, null]);
    expect(within(steps[0]).getByText("12,3 MiB/s · quedan 3 min 20 s")).toBeInTheDocument();
    expect(screen.getAllByText("Pendiente")).toHaveLength(2);
  });

  it("foco_verificando_no_retrocede", () => {
    render(FocusedDownload, { unit: verifyingByPhase() });

    expect(bars()).toHaveLength(2);
    const [main, verify] = bars();
    expect(main.value).toBe(TOTAL);
    expect(screen.getByText("100 %")).toBeInTheDocument();
    expect(verify.value).toBe(0);
    expect(screen.getByText("Verificando ahora")).toBeInTheDocument();
    const steps = within(screen.getByRole("list", { name: "Fases" })).getAllByRole("listitem");
    expect(steps[0]).toHaveTextContent("Completada");
    expect(steps[1]).toHaveClass("phase-verify");
    expect(steps[1]).toHaveAttribute("aria-current", "step");
    expect(steps[1]).toHaveTextContent("0 % · 1,5 GiB/s · quedan 3 s");
  });

  it("foco_verificando_sin_evento", () => {
    render(FocusedDownload, { unit: unit("Verifying") });

    const steps = within(screen.getByRole("list", { name: "Fases" })).getAllByRole("listitem");
    expect(steps[1]).toHaveTextContent("En curso");
    expect(screen.queryByText(/\/s/)).toBeNull();
    expect(bars()).toHaveLength(1);
    expect(buttonNames()).toEqual(["Cancelar"]);
  });

  it("foco_subtitulo", () => {
    render(FocusedDownload, {
      unit: unit("Downloading", {
        files: [{ relative_path: "modelo-Q4_K_M.gguf", size: TOTAL, status: "Pending" }],
      }),
    });

    expect(screen.getByText("ana/modelo-GGUF · modelo-Q4_K_M.gguf")).toBeInTheDocument();
  });

  it("foco_pulsar_pausar", async () => {
    const calls: { cmd: string; args: unknown }[] = [];
    mockIPC((cmd, args) => {
      calls.push({ cmd, args });
    });
    render(FocusedDownload, { unit: unit("Downloading") });

    await fireEvent.click(screen.getByRole("button", { name: "Pausar" }));

    expect(calls).toEqual([{ cmd: "downloads_pause", args: { id: 1 } }]);
  });

  it("foco_error_de_orden_se_muestra", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "Descarga desconocida" };
    });
    render(FocusedDownload, { unit: unit("Downloading") });

    await fireEvent.click(screen.getByRole("button", { name: "Pausar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Descarga desconocida");
  });

  it("error_de_orden_desaparece_con_snapshot_nuevo", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "X" };
    });
    const { rerender } = render(FocusedDownload, { unit: unit("Downloading") });

    await fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("X");

    await rerender({ unit: unit("Downloading", { version: 2 }) });

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("error_de_orden_persiste_sin_snapshot_nuevo", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "X" };
    });
    const { rerender } = render(FocusedDownload, { unit: unit("Downloading") });

    await fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
    await screen.findByRole("alert");

    await rerender({ unit: unit("Downloading") });

    expect(screen.getByRole("alert")).toHaveTextContent("X");
  });

  it("foco_sin_style", () => {
    const { container } = render(FocusedDownload, { unit: verifyingByPhase() });

    expect(bars()).toHaveLength(2);
    for (const bar of bars()) {
      expect(bar).not.toHaveAttribute("style");
    }
    expect(container.querySelector("[style]")).toBeNull();
  });
});
