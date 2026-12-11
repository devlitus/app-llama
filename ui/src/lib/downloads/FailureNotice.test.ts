import { fireEvent, render, screen } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import FailureNotice from "./FailureNotice.svelte";
import type { UnitView } from "./store.svelte";
import type { FailureKind } from "./types";

afterEach(clearMocks);

function failed(kind: FailureKind): UnitView {
  return {
    id: 1,
    version: 1,
    repo_id: "ana/modelo-GGUF",
    revision: "9217aaaa",
    display_name: "modelo-Q4_K_M",
    state: { Failed: kind },
    total_bytes: 4_831_838_208,
    files: [],
  };
}

describe("FailureNotice", () => {
  it("aviso_muestra_el_motivo", () => {
    render(FailureNotice, { unit: failed("NotFound"), onRemove: vi.fn() });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("modelo-Q4_K_M");
    expect(alert).toHaveTextContent("El fichero ya no existe en Hugging Face.");
  });

  it("aviso_botones", () => {
    render(FailureNotice, { unit: failed("Network"), onRemove: vi.fn() });

    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent?.trim());
    expect(names).toEqual(["Reintentar", "Quitar"]);
    expect(screen.getByRole("button", { name: "Reintentar" })).toHaveClass(
      "button-primary",
    );
    expect(screen.getByRole("button", { name: "Quitar" })).toHaveClass(
      "button-secondary",
    );
  });

  it("aviso_reintentar_invoca", async () => {
    const calls: { cmd: string; args: unknown }[] = [];
    mockIPC((cmd, args) => {
      calls.push({ cmd, args });
    });
    render(FailureNotice, { unit: failed("Network"), onRemove: vi.fn() });

    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(calls).toEqual([{ cmd: "downloads_retry", args: { id: 1 } }]);
  });

  it("aviso_quitar_delega_en_on_remove", async () => {
    const calls: string[] = [];
    mockIPC((cmd) => {
      calls.push(cmd);
    });
    const onRemove = vi.fn();
    render(FailureNotice, { unit: failed("Network"), onRemove });

    await fireEvent.click(screen.getByRole("button", { name: "Quitar" }));

    expect(onRemove.mock.calls).toEqual([[1]]);
    expect(calls).toEqual([]);
  });

  it("aviso_error_de_reintento", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "Descarga desconocida" };
    });
    const { container } = render(FailureNotice, {
      unit: failed("Network"),
      onRemove: vi.fn(),
    });

    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Descarga desconocida")).toHaveClass(
      "error-text",
    );
    expect(container.querySelectorAll("p.error-text")).toHaveLength(1);
  });

  it("error_de_orden_desaparece_con_snapshot_nuevo", async () => {
    mockIPC(() => {
      throw { code: "UnknownDownload", message: "X" };
    });
    const { rerender } = render(FailureNotice, { unit: failed("Network"), onRemove: vi.fn() });

    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("X")).toBeInTheDocument();

    await rerender({ unit: { ...failed("Network"), version: 2 }, onRemove: vi.fn() });

    expect(screen.queryByText("X")).toBeNull();
  });

  it("aviso_sin_style", () => {
    const { container } = render(FailureNotice, {
      unit: failed("Network"),
      onRemove: vi.fn(),
    });

    expect(container.querySelector("[style]")).toBeNull();
  });
});
