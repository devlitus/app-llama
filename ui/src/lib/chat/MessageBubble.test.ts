import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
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
});
