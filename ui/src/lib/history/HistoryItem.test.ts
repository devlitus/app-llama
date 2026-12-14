import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Routes } from "../library/test-support";
import HistoryItem from "./HistoryItem.svelte";
import { historyHarness, summaryFixture } from "./test-support";

afterEach(() => {
  cleanup();
  clearMocks();
});

async function mount(routes: Routes = {}) {
  const harness = historyHarness({ history_list: () => [summaryFixture(7, "Hola")], ...routes });
  await harness.list.refresh();
  const onNavigate = vi.fn();
  const onOpenFailed = vi.fn();
  render(HistoryItem, {
    id: 7,
    list: harness.list,
    chat: harness.chat,
    timeZone: "UTC",
    onNavigate,
    onOpenFailed,
  });
  return { ...harness, onNavigate, onOpenFailed };
}

const optionsButton = () => screen.getByRole("button", { name: "Opciones de Hola" });

async function openRename() {
  await fireEvent.click(optionsButton());
  await fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
  return screen.getByRole("textbox", { name: "Nuevo título" });
}

describe("HistoryItem", () => {
  it("item_abre_conversacion", async () => {
    const { tauri, onNavigate } = await mount();

    await fireEvent.click(screen.getByRole("button", { name: /^Hola/ }));

    await vi.waitFor(() => expect(onNavigate).toHaveBeenCalledTimes(1));
    expect(onNavigate).toHaveBeenCalledWith("chat");
    expect(tauri.callsTo("history_open")).toEqual([{ cmd: "history_open", args: { id: 7 } }]);
  });

  it("item_abrir_rechazado_avisa_sin_navegar", async () => {
    const { onNavigate, onOpenFailed } = await mount({
      history_open: () => Promise.reject({ code: "HistoryNotFound", message: "La conversación ya no existe" }),
    });

    await fireEvent.click(screen.getByRole("button", { name: /^Hola/ }));

    await vi.waitFor(() => expect(onOpenFailed).toHaveBeenCalledWith("La conversación ya no existe"));
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("item_opciones_con_aria_expanded", async () => {
    await mount();
    expect(optionsButton()).toHaveAttribute("aria-expanded", "false");

    await fireEvent.click(optionsButton());

    expect(optionsButton()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Renombrar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Borrar" })).toBeInTheDocument();
  });

  it("item_renombra_en_linea", async () => {
    const { tauri } = await mount({
      history_rename: (args) => summaryFixture(args.id as number, args.title as string),
    });
    const input = await openRename();
    expect(input).toHaveValue("Hola");
    expect(input).toHaveFocus();

    await fireEvent.input(input, { target: { value: "Nuevo" } });
    await fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("button", { name: /^Nuevo/ })).toHaveAttribute("title", "Nuevo");
    expect(tauri.callsTo("history_rename")).toEqual([{ cmd: "history_rename", args: { id: 7, title: "Nuevo" } }]);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("item_renombrar_escape_cancela_y_devuelve_foco", async () => {
    const { tauri } = await mount();
    const input = await openRename();

    await fireEvent.keyDown(input, { key: "Escape" });

    expect(tauri.callsTo("history_rename")).toHaveLength(0);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Hola/ })).toBeInTheDocument();
    await vi.waitFor(() => expect(optionsButton()).toHaveFocus());
  });

  it("item_renombrar_muestra_error", async () => {
    const message = "El título debe tener entre 1 y 120 caracteres";
    await mount({ history_rename: () => Promise.reject({ code: "InvalidTitle", message }) });
    const input = await openRename();

    await fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("textbox", { name: "Nuevo título" })).toBeInTheDocument();
  });

  it("item_borrar_pide_confirmacion", async () => {
    const { tauri } = await mount();
    await fireEvent.click(optionsButton());

    await fireEvent.click(screen.getByRole("button", { name: "Borrar" }));
    expect(screen.getByRole("button", { name: "Confirmar borrado" })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(tauri.callsTo("history_delete")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Borrar" })).toBeInTheDocument();
  });

  it("item_borrar_confirmado", async () => {
    const { tauri } = await mount();
    await fireEvent.click(optionsButton());
    await fireEvent.click(screen.getByRole("button", { name: "Borrar" }));

    await fireEvent.click(screen.getByRole("button", { name: "Confirmar borrado" }));

    await vi.waitFor(() => expect(screen.queryByRole("listitem")).not.toBeInTheDocument());
    expect(tauri.callsTo("history_delete")).toEqual([{ cmd: "history_delete", args: { id: 7 } }]);
  });

  it("item_borrar_rechazado_muestra_error", async () => {
    const message = "El historial está ocupado";
    const { chat, tauri } = await mount({ history_delete: () => Promise.reject({ code: "HistoryBusy", message }) });
    const deleted = vi.spyOn(chat, "conversationDeleted");
    await fireEvent.click(optionsButton());
    await fireEvent.click(screen.getByRole("button", { name: "Borrar" }));

    await fireEvent.click(screen.getByRole("button", { name: "Confirmar borrado" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(tauri.callsTo("history_delete")).toHaveLength(1);
    expect(screen.getByRole("listitem")).toBeInTheDocument();
    expect(deleted).not.toHaveBeenCalled();
  });

  it("item_sin_style", async () => {
    await mount();
    await openRename();

    expect(document.querySelectorAll("[style]")).toHaveLength(0);
  });
});
