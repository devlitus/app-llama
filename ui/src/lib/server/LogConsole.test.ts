import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import LogConsole from "./LogConsole.svelte";
import type { LogLine } from "./types";

afterEach(cleanup);

function line(seq: number, stream: LogLine["stream"] = "Stdout"): LogLine {
  return { seq, stream, text: `línea ${seq}` };
}

// jsdom no maqueta: se fijan las medidas que el componente lee para decidir si sigue al final.
function layout(viewport: HTMLElement, scrollTop: number): void {
  Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
  Object.defineProperty(viewport, "clientHeight", { value: 100, configurable: true });
  Object.defineProperty(viewport, "scrollTop", { value: scrollTop, writable: true, configurable: true });
}

const viewport = () => screen.getByRole("log");

describe("LogConsole", () => {
  it("consola_diferencia_stderr", () => {
    render(LogConsole, { lines: [line(0, "Stdout"), line(1, "Stderr")], dropped: 0, onClear: () => undefined });

    expect(screen.getByText("línea 1")).toHaveClass("stderr");
    expect(screen.getByText("línea 0")).not.toHaveClass("stderr");
  });

  it("consola_sin_descartadas_no_muestra_contador", () => {
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear: () => undefined });

    expect(screen.queryByText(/descartada/)).not.toBeInTheDocument();
  });

  it("limpiar_vista_avisa_al_padre", async () => {
    const onClear = vi.fn();
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear });

    await fireEvent.click(screen.getByRole("button", { name: "Limpiar vista" }));

    expect(onClear).toHaveBeenCalledOnce();
  });

  it("consola_sigue_el_final_al_llegar_lineas", async () => {
    const view = render(LogConsole, { lines: [line(0)], dropped: 0, onClear: () => undefined });
    layout(viewport(), 0);

    await view.rerender({ lines: [line(0), line(1)], dropped: 0, onClear: () => undefined });

    expect(viewport().scrollTop).toBe(1000);
  });

  it("consola_no_se_desplaza_si_el_usuario_subio", async () => {
    const view = render(LogConsole, { lines: [line(0)], dropped: 0, onClear: () => undefined });
    layout(viewport(), 0);
    await fireEvent.scroll(viewport());

    await view.rerender({ lines: [line(0), line(1)], dropped: 0, onClear: () => undefined });

    expect(viewport().scrollTop).toBe(0);
  });

  it("consola_retoma_el_seguimiento_al_volver_al_final", async () => {
    const view = render(LogConsole, { lines: [line(0)], dropped: 0, onClear: () => undefined });
    layout(viewport(), 0);
    await fireEvent.scroll(viewport());
    viewport().scrollTop = 900;
    await fireEvent.scroll(viewport());

    await view.rerender({ lines: [line(0), line(1)], dropped: 0, onClear: () => undefined });

    expect(viewport().scrollTop).toBe(1000);
  });
});
