import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MessageBubble from "./MessageBubble.svelte";
import type { Msg } from "./state";

afterEach(cleanup);

function msg(overrides: Partial<Msg>): Msg {
  return { id: "0-assistant", role: "assistant", content: "", reasoning: "", state: "complete", ...overrides };
}

function article(container: HTMLElement): HTMLElement {
  const element = container.querySelector("article");
  if (element === null) throw new Error("article no encontrado");
  return element;
}

describe("MessageBubble", () => {
  it("burbuja_usuario_con_clases", () => {
    const { container } = render(MessageBubble, { msg: msg({ id: "0-user", role: "user", content: "Hola" }) });

    expect(article(container).className).toBe("message message-user");
    expect(article(container).textContent?.trim()).toBe("Hola");
  });

  it("burbuja_asistente_con_clases", () => {
    const { container } = render(MessageBubble, { msg: msg({ content: "a" }) });

    expect(article(container).className).toBe("message message-assistant");
  });

  it("burbuja_error_en_bloque_alerta", () => {
    render(MessageBubble, { msg: msg({ state: "error", error: "X" }) });

    const alert = screen.getByRole("alert");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(alert.tagName).toBe("P");
    expect(alert.className).toBe("error-message message-error");
    expect(alert.textContent).toBe("Error: X");
  });

  it("burbuja_insignia_interrumpido", () => {
    const { container } = render(MessageBubble, {
      msg: msg({ state: "interrupted", content: "Par", error: "se cortó" }),
    });

    const badge = container.querySelector("div.message-status > span.badge.message-badge");
    expect(badge?.textContent).toBe("Interrumpido");
  });

  it("burbuja_reintentar_en_error", async () => {
    const onRetry = vi.fn();
    render(MessageBubble, { msg: msg({ state: "error", error: "X" }), onRetry, retryDisabled: false });

    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("burbuja_reintentar_deshabilitado", () => {
    render(MessageBubble, { msg: msg({ state: "error", error: "X" }), onRetry: vi.fn(), retryDisabled: true });

    expect(screen.getByRole("button", { name: "Reintentar" })).toBeDisabled();
  });

  it.each(["stopped", "complete"] as const)("burbuja_sin_reintentar_si_detenido (%s)", (state) => {
    render(MessageBubble, { msg: msg({ state, content: "a" }), onRetry: vi.fn(), retryDisabled: false });

    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });
});
