import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DownloadSnapshot, FailureKind, UnitState } from "../lib/downloads/types";
import Downloads from "./Downloads.svelte";

afterEach(() => {
  cleanup();
  clearMocks();
});

function snapshot(id: number, state: UnitState = "Queued"): DownloadSnapshot {
  return {
    id,
    version: 1,
    repo_id: "ana/modelo-GGUF",
    revision: "9217aaaa",
    display_name: `modelo-${id}`,
    state,
    total_bytes: 1024,
    files: [],
  };
}

const FOCUS = { name: "Descarga en curso" };
const FAILED = { name: "Descargas con error" };
const failed: FailureKind = "Network";

function mockList(
  list: DownloadSnapshot[],
  onCall: (cmd: string, args: unknown) => unknown = () => undefined,
): void {
  mockIPC((cmd, args) => (cmd === "downloads_list" ? list : onCall(cmd, args)), {
    shouldMockEvents: true,
  });
}

function mockMixedGroups(): void {
  mockList([snapshot(1, "Downloading"), snapshot(2, "Paused"), snapshot(3, { Failed: failed })]);
}

async function emitProgress(id: number): Promise<void> {
  await emit("downloads://progress", {
    id,
    downloaded_bytes: 1024,
    total_bytes: 4096,
    bytes_per_sec: 1000,
    eta_secs: 3,
    phase: "Download",
  });
}

describe("Downloads", () => {
  it("vista_lista_inicial_y_eventos", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mockList([snapshot(1)]);
    render(Downloads);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Descargas");
    expect(await screen.findByText("modelo-1")).toBeInTheDocument();

    await emit("downloads://state", snapshot(2));

    const queue = await screen.findByRole("region", { name: "A continuación · 2" });
    await waitFor(() => expect(within(queue).getAllByRole("listitem")).toHaveLength(2));
    const logged = [...warn.mock.calls, ...error.mock.calls].flat().join(" ");
    expect(logged).not.toContain("each_key_duplicate");
    warn.mockRestore();
    error.mockRestore();
  });

  it("vista_sin_descargas", async () => {
    mockList([]);
    render(Downloads);

    expect(await screen.findByText("No hay descargas")).toBeInTheDocument();
    expect(screen.queryByRole("region", FOCUS)).toBeNull();
    expect(screen.queryByRole("region", { name: /^A continuación/ })).toBeNull();
  });

  it("vista_reparte_por_grupos", async () => {
    mockMixedGroups();
    render(Downloads);

    const focus = await screen.findByRole("region", FOCUS);
    await emitProgress(1);
    expect(within(focus).getByRole("heading", { level: 2 })).toHaveTextContent("modelo-1");
    const queue = screen.getByRole("region", { name: "A continuación · 1" });
    expect(within(queue).getByText("modelo-2")).toBeInTheDocument();
    const failures = screen.getByRole("region", FAILED);
    expect(within(failures).getByRole("alert")).toHaveTextContent("modelo-3");
    for (const region of [focus, queue]) {
      expect(within(region).queryByText("modelo-3")).toBeNull();
    }
    expect(within(failures).queryByText("modelo-1")).toBeNull();
    expect(within(failures).queryByText("modelo-2")).toBeNull();
  });

  it("vista_sin_foco", async () => {
    mockList([snapshot(1, "Paused"), snapshot(2, "Queued")]);
    render(Downloads);

    const focus = await screen.findByRole("region", FOCUS);
    expect(within(focus).getByText("Ninguna descarga en curso")).toBeInTheDocument();
    expect(within(focus).queryAllByRole("progressbar")).toHaveLength(0);
    const queue = screen.getByRole("region", { name: /^A continuación/ });
    const names = within(queue)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("strong")?.textContent);
    expect(names).toEqual(["modelo-2", "modelo-1"]);
  });

  it("vista_cola_vacia", async () => {
    mockList([snapshot(1, "Downloading")]);
    render(Downloads);

    const queue = await screen.findByRole("region", { name: "A continuación · 0" });
    expect(within(queue).getByText("Nada en cola")).toBeInTheDocument();
  });

  it("vista_sin_fallidas_sin_region", async () => {
    mockList([snapshot(1)]);
    render(Downloads);

    await screen.findByText("modelo-1");
    expect(screen.queryByRole("region", FAILED)).toBeNull();
  });

  it("vista_foco_pasa_a_cola_por_evento", async () => {
    mockList([snapshot(1, "Downloading")]);
    render(Downloads);
    await screen.findByRole("heading", { level: 2, name: "modelo-1" });
    await emitProgress(1);

    await emit("downloads://state", { ...snapshot(1, "Paused"), version: 2 });

    const focus = await screen.findByRole("region", FOCUS);
    await waitFor(() =>
      expect(within(focus).getByText("Ninguna descarga en curso")).toBeInTheDocument(),
    );
    const queue = screen.getByRole("region", { name: "A continuación · 1" });
    expect(within(queue).getByText("modelo-1")).toBeInTheDocument();
  });

  it("vista_quitar_fallida", async () => {
    const calls: unknown[] = [];
    mockList([snapshot(3, { Failed: failed })], (cmd, args) => {
      if (cmd === "downloads_remove") {
        calls.push(args);
        return null;
      }
      return undefined;
    });
    render(Downloads);

    const failures = await screen.findByRole("region", FAILED);
    await fireEvent.click(within(failures).getByRole("button", { name: "Quitar" }));

    await waitFor(() => expect(screen.queryByRole("region", FAILED)).toBeNull());
    expect(calls).toEqual([{ id: 3 }]);
  });

  it("vista_quitar_rechazado_muestra_error", async () => {
    mockIPC(
      (cmd) => {
        if (cmd === "downloads_list") return [snapshot(3, { Failed: failed })];
        if (cmd === "downloads_remove")
          throw { code: "UnknownDownload", message: "Descarga desconocida" };
        return undefined;
      },
      { shouldMockEvents: true },
    );
    render(Downloads);

    await fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));

    expect(await screen.findByText("Descarga desconocida")).toHaveAttribute("role", "alert");
    expect(within(screen.getByRole("region", FAILED)).getByText("modelo-3")).toBeInTheDocument();
  });

  it("vista_error_de_carga", async () => {
    mockIPC(
      (cmd) => {
        if (cmd === "downloads_list") throw { code: "Internal", message: "fallo" };
        return undefined;
      },
      { shouldMockEvents: true },
    );
    render(Downloads);

    expect(await screen.findByRole("alert")).toHaveTextContent("fallo");
  });

  it("vista_sin_style", async () => {
    mockMixedGroups();
    const { container } = render(Downloads);

    await screen.findByRole("region", FOCUS);
    expect(container.querySelector("[style]")).toBeNull();
  });
});
