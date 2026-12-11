import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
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
  it("consola_colorea_por_nivel", () => {
    const lines: LogLine[] = [
      { seq: 0, stream: "Stderr", text: "0.01.000 I info" },
      { seq: 1, stream: "Stderr", text: "0.01.001 W aviso" },
      { seq: 2, stream: "Stderr", text: "0.01.002 E fallo" },
      { seq: 3, stream: "Stderr", text: "sin nivel" },
    ];
    render(LogConsole, { lines, dropped: 0, onClear: () => undefined });

    const info = screen.getByText("0.01.000 I info");
    expect(info).not.toHaveClass("log-error");
    expect(info).not.toHaveClass("log-warning");
    expect(screen.getByText("0.01.001 W aviso")).toHaveClass("log-warning");
    expect(screen.getByText("0.01.002 E fallo")).toHaveClass("log-error");
    expect(screen.getByText("sin nivel")).toHaveClass("log-error");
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

  const MIXED = [line(0, "Stdout"), line(1, "Stderr"), line(2, "Stdout")];
  const noop = () => undefined;
  const logTexts = () => [...viewport().querySelectorAll(".log-line")].map((el) => el.textContent);
  const filterButton = (name: string) => screen.getByRole("button", { name });
  const follow = () => screen.getByRole("switch", { name: "Seguir al final" });

  it("filtro_todo_por_defecto", () => {
    render(LogConsole, { lines: MIXED, dropped: 0, onClear: noop });

    expect(filterButton("Todo")).toHaveAttribute("aria-pressed", "true");
    expect(filterButton("Solo stderr")).toHaveAttribute("aria-pressed", "false");
    expect(logTexts()).toEqual(["línea 0", "línea 1", "línea 2"]);
    const group = screen.getByRole("group", { name: "Filtro del registro" });
    expect(group).toContainElement(filterButton("Todo"));
    expect(group).toContainElement(filterButton("Solo stderr"));
  });

  it("filtro_solo_stderr", async () => {
    render(LogConsole, { lines: MIXED, dropped: 0, onClear: noop });

    await fireEvent.click(filterButton("Solo stderr"));

    expect(logTexts()).toEqual(["línea 1"]);
    expect(filterButton("Todo")).toHaveAttribute("aria-pressed", "false");
    expect(filterButton("Solo stderr")).toHaveAttribute("aria-pressed", "true");
  });

  it("filtro_vuelve_a_todo", async () => {
    render(LogConsole, { lines: MIXED, dropped: 0, onClear: noop });

    await fireEvent.click(filterButton("Solo stderr"));
    await fireEvent.click(filterButton("Todo"));

    expect(logTexts()).toEqual(["línea 0", "línea 1", "línea 2"]);
  });

  it("filtro_stderr_sin_lineas", async () => {
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });

    await fireEvent.click(filterButton("Solo stderr"));

    expect(within(viewport()).getByText("No hay líneas de stderr")).toHaveClass("empty-state");
    expect(viewport().querySelectorAll(".log-line")).toHaveLength(0);
  });

  it("consola_vacia_avisa", () => {
    render(LogConsole, { lines: [], dropped: 0, onClear: noop });

    expect(within(viewport()).getByText("Sin registro todavía")).toHaveClass("empty-state");
  });

  it("filtro_sobrevive_a_lineas_nuevas", async () => {
    const view = render(LogConsole, { lines: MIXED, dropped: 0, onClear: noop });
    await fireEvent.click(filterButton("Solo stderr"));

    await view.rerender({ lines: [...MIXED, line(3, "Stderr")], dropped: 0, onClear: noop });

    expect(logTexts()).toEqual(["línea 1", "línea 3"]);
  });

  it("limpiar_no_cambia_el_filtro", async () => {
    const onClear = vi.fn();
    const view = render(LogConsole, { lines: MIXED, dropped: 0, onClear });
    await fireEvent.click(filterButton("Solo stderr"));

    await fireEvent.click(screen.getByRole("button", { name: "Limpiar vista" }));
    await view.rerender({ lines: [], dropped: 0, onClear });

    expect(filterButton("Solo stderr")).toHaveAttribute("aria-pressed", "true");
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("seguir_activo_al_montar", () => {
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });

    expect(follow()).toBeChecked();
  });

  it("subir_desmarca_seguir", async () => {
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });
    layout(viewport(), 0);

    await fireEvent.scroll(viewport());

    expect(follow()).not.toBeChecked();
  });

  it("marcar_seguir_va_al_final", async () => {
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });
    layout(viewport(), 0);
    await fireEvent.scroll(viewport());

    await fireEvent.click(follow());

    expect(follow()).toBeChecked();
    expect(viewport().scrollTop).toBe(1000);
  });

  it("desmarcar_seguir_no_desplaza", async () => {
    const view = render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });
    layout(viewport(), 900);

    await fireEvent.click(follow());
    await view.rerender({ lines: [line(0), line(1)], dropped: 0, onClear: noop });

    expect(follow()).not.toBeChecked();
    expect(viewport().scrollTop).toBe(900);
  });

  it("volver_al_final_marca_seguir", async () => {
    render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });
    layout(viewport(), 0);
    await fireEvent.scroll(viewport());
    viewport().scrollTop = 900;

    await fireEvent.scroll(viewport());

    expect(follow()).toBeChecked();
  });

  it("cambiar_filtro_siguiendo_va_al_final", async () => {
    render(LogConsole, { lines: MIXED, dropped: 0, onClear: noop });
    layout(viewport(), 0);

    await fireEvent.click(filterButton("Solo stderr"));

    expect(viewport().scrollTop).toBe(1000);
  });

  it("descartadas_en_el_pie", () => {
    const { container } = render(LogConsole, { lines: [line(0)], dropped: 500, onClear: noop });

    expect(container.querySelector(".log-footer")).toHaveTextContent(/^500 líneas descartadas$/);
  });

  it("sin_pie_sin_descartadas", () => {
    const { container } = render(LogConsole, { lines: [line(0)], dropped: 0, onClear: noop });

    expect(container.querySelector(".log-footer")).toBeNull();
  });

  it("un_solo_log", () => {
    render(LogConsole, { lines: MIXED, dropped: 0, onClear: noop });

    expect(screen.getAllByRole("log")).toHaveLength(1);
  });

  it("consola_sin_style", async () => {
    const { container } = render(LogConsole, { lines: MIXED, dropped: 3, onClear: noop });
    await fireEvent.click(filterButton("Solo stderr"));

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
