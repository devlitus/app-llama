import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Routes } from "../library/test-support";
import NavChat from "./NavChat.svelte";
import { detailFixture, historyHarness, summaryFixture } from "./test-support";

afterEach(() => {
  cleanup();
  clearMocks();
});

const NEVER = () => new Promise<never>(() => undefined);

function mount(routes: Routes = {}, expanded = false) {
  const harness = historyHarness(routes);
  const onNavigate = vi.fn();
  render(NavChat, {
    list: harness.list,
    chat: harness.chat,
    active: true,
    timeZone: "UTC",
    onNavigate,
    expanded,
  });
  return { ...harness, onNavigate };
}

const toggleButton = (name: string) => screen.getByRole("button", { name });

describe("NavChat", () => {
  it("nav_chat_boton_y_desplegable", () => {
    mount();

    expect(screen.getByRole("button", { name: "Chat" })).toHaveAttribute("aria-current", "page");
    const toggle = toggleButton("Mostrar conversaciones");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "nav-conversations");
    expect(toggle).toHaveTextContent("▼");
    expect(document.querySelector("#nav-conversations")).toBeNull();
  });

  it("nav_chat_desplegar_con_teclado", async () => {
    mount();
    const toggle = toggleButton("Mostrar conversaciones");
    toggle.focus();

    await fireEvent.keyDown(toggle, { key: "Enter" });
    await fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent("▲");
    expect(toggle).toHaveAttribute("aria-label", "Ocultar conversaciones");
    expect(document.querySelector("#nav-conversations")).not.toBeNull();

    await fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector("#nav-conversations")).toBeNull();
  });

  it("nav_chat_pulsar_chat_navega_despliega_y_abre_por_defecto", async () => {
    const { onNavigate, tauri } = mount({ history_list: () => [summaryFixture(9)] });

    await fireEvent.click(screen.getByRole("button", { name: "Chat" }));

    expect(onNavigate).toHaveBeenCalledWith("chat");
    expect(toggleButton("Ocultar conversaciones")).toHaveAttribute("aria-expanded", "true");
    await vi.waitFor(() => expect(tauri.callsTo("history_open")).toEqual([{ cmd: "history_open", args: { id: 9 } }]));
  });

  it("nav_chat_lista_conversaciones", async () => {
    mount({ history_list: () => [summaryFixture(1, "Hola"), summaryFixture(2, "Adiós")] }, true);

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Conversaciones" })).toBeInTheDocument();
    const first = within(items[0]).getByRole("button", { name: /^Hola/ });
    expect(first).toHaveAccessibleName("Hola 14/12/2026 09:05");
    expect(first).toHaveAttribute("title", "Hola");
    expect(within(items[1]).getByRole("button", { name: /^Adiós/ })).toBeInTheDocument();
  });

  it("nav_chat_marca_la_abierta", async () => {
    const { chat } = mount({ history_list: () => [summaryFixture(7, "Siete"), summaryFixture(8, "Ocho")] }, true);
    await chat.open(7);

    const seven = await screen.findByRole("button", { name: /^Siete/ });
    expect(seven).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /^Ocho/ })).not.toHaveAttribute("aria-current");
    expect(document.querySelector('[aria-current="page"]')).toBe(screen.getByRole("button", { name: "Chat" }));
  });

  it("nav_chat_vacio", async () => {
    mount({}, true);

    expect(await screen.findByText("Sin conversaciones guardadas")).toBeInTheDocument();
  });

  it("nav_chat_cargando", async () => {
    mount({ history_list: NEVER }, true);

    expect(await screen.findByRole("status")).toHaveTextContent("Cargando…");
  });

  it("nav_chat_error_y_reintento", async () => {
    const { tauri } = mount({ history_list: () => Promise.reject({ code: "HistoryBusy", message: "M" }) }, true);

    expect(await screen.findByRole("alert")).toHaveTextContent("M");
    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    await vi.waitFor(() => expect(tauri.callsTo("history_list")).toHaveLength(2));
  });

  it("nav_chat_historial_no_disponible", async () => {
    const { tauri } = mount({ history_status: () => ({ available: false, recovered: false }) }, true);

    expect(
      await screen.findByText("Historial no disponible: las conversaciones no se guardarán."),
    ).toBeInTheDocument();
    expect(tauri.callsTo("history_list")).toHaveLength(0);
    expect(screen.queryByText("Sin conversaciones guardadas")).not.toBeInTheDocument();
  });

  it("nav_chat_aviso_de_recuperacion", async () => {
    mount({ history_status: () => ({ available: true, recovered: true }) }, true);

    expect(
      await screen.findByText(
        "El historial estaba dañado: se guardó una copia (history.db.bak) y se empezó uno nuevo.",
      ),
    ).toHaveAttribute("role", "status");
  });

  it("nav_chat_abrir_rechazado_muestra_error", async () => {
    const { tauri } = mount(
      {
        history_list: () => [summaryFixture(3, "Vieja")],
        history_open: () => Promise.reject({ code: "HistoryNotFound", message: "La conversación ya no existe" }),
      },
      true,
    );

    await fireEvent.click(await screen.findByRole("button", { name: /^Vieja/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("La conversación ya no existe");
    await vi.waitFor(() => expect(tauri.callsTo("history_list")).toHaveLength(2));
  });

  it("nav_chat_error_de_apertura_se_limpia_al_abrir_otra", async () => {
    mount(
      {
        history_list: () => [summaryFixture(3, "Vieja"), summaryFixture(4, "Nueva")],
        history_open: (args) =>
          args.id === 3
            ? Promise.reject({ code: "HistoryNotFound", message: "La conversación ya no existe" })
            : detailFixture(4),
      },
      true,
    );

    await fireEvent.click(await screen.findByRole("button", { name: /^Vieja/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La conversación ya no existe");

    await fireEvent.click(screen.getByRole("button", { name: /^Nueva/ }));

    await vi.waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("nav_chat_sin_style", async () => {
    mount({ history_list: () => [summaryFixture(1, "Hola")] }, true);
    await screen.findByRole("list", { name: "Conversaciones" });

    expect(document.querySelectorAll("[style]")).toHaveLength(0);
  });
});
