import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.svelte";
import { detailFixture, summaryFixture } from "./lib/history/test-support";
import { mockTauri, type Routes } from "./lib/library/test-support";
import { SECTIONS } from "./lib/navigation";

afterEach(() => {
  // Desmontar antes: Downloads se desuscribe al salir y necesita el mock de eventos vivo.
  cleanup();
  clearMocks();
});

const nav = () => screen.getByRole("navigation", { name: "Secciones" });

function sectionButtons(): HTMLElement[] {
  return within(nav())
    .getAllByRole("button")
    .filter((button) => button.classList.contains("nav-section"));
}

describe("App", () => {
  it("muestra_seis_botones_de_navegacion", () => {
    render(App);
    expect(sectionButtons().map((b) => b.textContent?.trim())).toEqual(
      SECTIONS.map((s) => s.label),
    );
  });

  it("seccion_inicial_explorar", () => {
    render(App);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Explorar");
    expect(screen.getByRole("button", { name: "Explorar" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("navega_a_cada_seccion", async () => {
    render(App);
    for (const { label } of SECTIONS) {
      await fireEvent.click(screen.getByRole("button", { name: label }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(label);
      const current = sectionButtons().filter((b) => b.getAttribute("aria-current") === "page");
      expect(current).toHaveLength(1);
      expect(current[0]).toHaveTextContent(label);
    }
  });

  it("descargar_desde_la_ficha_navega_a_descargas", async () => {
    const part = { path: "m-Q4.gguf", size: 2_147_483_648, sha256: null };
    const detail = {
      info: {
        id: "a/open",
        gated: "Open",
        downloads: 1,
        likes: 1,
        gguf: null,
        license: null,
        license_name: null,
        sha: null,
        author: null,
        base_model: null,
        pipeline_tag: null,
        datasets: [],
        languages: [],
        tags: [],
        params_total: null,
      },
      ctx: 4096,
      budget: { gpu_bytes: null, ram_bytes: null, unified: false, usable_percent: 80 },
      variants: [
        {
          variant: { name: "Q4", quant: "Q4", parts: [part], total_bytes: part.size, complete: true },
          estimate: { bytes: 1, kv_included: true },
          fit: "Gpu",
          recommended: false,
        },
      ],
      revision: "9217a1b2c3d4e5f60718293a4b5c6d7e8f901234",
    };
    const found = {
      items: [
        {
          model: {
            id: "a/open",
            downloads: 1,
            likes: 1,
            gated: "Open",
            last_modified: "2026-11-12T02:15:52.000Z",
            pipeline_tag: null,
            gguf: null,
          },
          hint: null,
        },
      ],
      next: null,
      hidden: { no_fit: 0, unknown_size: 0 },
      fit_filter: true,
    };
    const responses: Record<string, unknown> = {
      hf_search: found,
      hf_model_detail: detail,
      hf_model_sheet: new Promise(() => undefined),
      downloads_enqueue_hf: 7,
      downloads_list: [],
    };
    mockIPC((cmd) => responses[cmd], { shouldMockEvents: true });
    render(App);

    await fireEvent.input(screen.getByRole("searchbox"), { target: { value: "llama" } });
    await fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await fireEvent.click(await screen.findByRole("button", { name: /a\/open/ }));
    await fireEvent.click(await screen.findByRole("button", { name: "Descargar" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Descargas"),
    );
    expect(
      within(screen.getByRole("navigation", { name: "Secciones" })).getByRole("button", {
        name: "Descargas",
      }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("cambiar_directorio_en_ajustes_recarga_la_biblioteca", async () => {
    const commands: string[] = [];
    const responses: Record<string, unknown> = {
      library_list: [],
      library_models_dir: { path: "C:\\m", is_default: true },
      "plugin:dialog|open": "D:\\modelos",
      library_set_models_dir: { path: "D:\\modelos", is_default: false },
      runtime_hardware: null,
      runtime_status: "NotInstalled",
      hf_token_status: { present: false, user: null, invalid: false },
      app_info: { name: "app-llama", version: "0.1.0" },
    };
    mockIPC(
      (cmd) => {
        commands.push(cmd);
        return responses[cmd];
      },
      { shouldMockEvents: true },
    );
    render(App);
    const goTo = (name: string) =>
      fireEvent.click(within(screen.getByRole("navigation", { name: "Secciones" })).getByRole("button", { name }));

    await goTo("Biblioteca");
    await screen.findByText("No hay modelos en la biblioteca");
    await goTo("Ajustes");
    await fireEvent.click(screen.getByRole("button", { name: "Almacenamiento" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Cambiar carpeta…" }));
    await waitFor(() => expect(commands).toContain("library_set_models_dir"));
    await goTo("Biblioteca");
    await screen.findByText("No hay modelos en la biblioteca");

    const lists = commands.flatMap((cmd, index) => (cmd === "library_list" ? [index] : []));
    expect(lists).toHaveLength(2);
    expect(lists[1]).toBeGreaterThan(commands.indexOf("library_set_models_dir"));
  });

  it("click_en_la_activa_no_cambia", async () => {
    render(App);
    await fireEvent.click(screen.getByRole("button", { name: "Explorar" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Explorar");
  });

  describe("historial en la barra lateral", () => {
    // El chat y la lista son singletons de módulo (con estado privado, como la apertura por
    // defecto): se recargan por test para que ninguno dependa del orden de ejecución.
    // Svelte y testing-library se recargan junto con App para no mezclar dos runtimes.
    let renderFresh: () => void;
    let cleanupFresh: () => void;
    beforeEach(async () => {
      vi.resetModules();
      const fresh = await import("@testing-library/svelte");
      const { default: FreshApp } = await import("./App.svelte");
      renderFresh = () => fresh.render(FreshApp);
      cleanupFresh = fresh.cleanup;
    });
    afterEach(() => cleanupFresh());

    const messages = ["a", "b", "c", "d"].map((content, index) => ({
      id: index + 1,
      role: index % 2 === 0 ? "user" : "assistant",
      content,
      reasoning: "",
      state: "complete",
      error: null,
      finish_reason: null,
      timings: null,
    }));
    const seven = { ...detailFixture(7), title: "Siete", messages };

    function mountApp(routes: Routes = {}) {
      const tauri = mockTauri({
        history_status: () => ({ available: true, recovered: false }),
        history_list: () => [],
        library_list: () => [],
        library_models_dir: () => ({ path: "C:\\m", is_default: true }),
        server_status: () => "Stopped",
        server_logs: () => ({ lines: [], dropped: 0 }),
        ...routes,
      });
      renderFresh();
      return tauri;
    }

    const goTo = (name: string) => fireEvent.click(within(nav()).getByRole("button", { name }));
    const toggle = (name = "Mostrar conversaciones") => within(nav()).getByRole("button", { name });
    const conversationTitle = () => document.querySelector(".chat-conversation-title");

    async function openSeven() {
      await goTo("Chat");
      await fireEvent.click(await screen.findByRole("button", { name: /^Siete/ }));
      await waitFor(() => expect(conversationTitle()).toHaveTextContent("Siete"));
    }

    const listSeven = { history_list: () => [summaryFixture(7, "Siete")], history_open: () => seven };

    it("app_chat_tiene_desplegable_en_la_barra", () => {
      mountApp();

      const buttons = within(nav()).getAllByRole("button");
      const chat = buttons.findIndex((b) => b.textContent?.trim() === "Chat");
      expect(buttons[chat + 1]).toBe(toggle());
      expect(toggle()).toHaveAttribute("aria-expanded", "false");
    });

    it("app_desplegable_se_conserva_al_cambiar_de_seccion", async () => {
      mountApp({ history_list: () => [summaryFixture(1, "Hola")] });
      await fireEvent.click(toggle());
      await goTo("Biblioteca");

      expect(toggle("Ocultar conversaciones")).toHaveAttribute("aria-expanded", "true");
      expect(await within(nav()).findByRole("button", { name: /^Hola/ })).toBeVisible();
    });

    it("nav_chat_abrir_conversacion_navega_y_carga", async () => {
      mountApp(listSeven);
      await fireEvent.click(toggle());
      await fireEvent.click(await screen.findByRole("button", { name: /^Siete/ }));

      await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Chat"));
      await waitFor(() => expect(document.querySelectorAll(".message")).toHaveLength(4));
      expect(conversationTitle()).toHaveTextContent("Siete");
    });

    it("nav_chat_conversacion_nueva_aparece_primera", async () => {
      const tauri = mountApp({
        server_status: () => ({ Ready: { port: 8080 } }),
        server_running: () => null,
        history_list: () => [summaryFixture(1, "Vieja")],
        history_start_turn: () => ({
          conversation: summaryFixture(11, "Hola"),
          user_message_id: 1,
          assistant_message_id: 2,
        }),
      });
      await fireEvent.click(toggle());
      await goTo("Chat");
      const input = await screen.findByRole("textbox", { name: "Mensaje" });
      await waitFor(() => expect(input).toBeEnabled());
      await fireEvent.input(input, { target: { value: "Hola" } });
      await fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

      await waitFor(() => {
        const first = within(nav()).getAllByRole("listitem")[0];
        expect(within(first).getByRole("button", { name: /^Hola/ })).toBeInTheDocument();
      });
      // Refresco al desplegar y apertura por defecto; enviar el mensaje no vuelve a pedir la lista.
      expect(tauri.callsTo("history_list")).toHaveLength(2);
    });

    it("nav_chat_renombrar_actualiza_cabecera", async () => {
      mountApp({ ...listSeven, history_rename: () => ({ ...summaryFixture(7, "N") }) });
      await fireEvent.click(toggle());
      await openSeven();

      await fireEvent.click(within(nav()).getByRole("button", { name: "Opciones de Siete" }));
      await fireEvent.click(within(nav()).getByRole("button", { name: "Renombrar" }));
      const input = within(nav()).getByRole("textbox", { name: "Nuevo título" });
      await fireEvent.input(input, { target: { value: "N" } });
      await fireEvent.keyDown(input, { key: "Enter" });

      await waitFor(() => expect(conversationTitle()).toHaveTextContent("N"));
      expect(conversationTitle()).not.toHaveTextContent("Siete");
    });

    it("nav_chat_borrar_la_abierta_vacia_el_chat", async () => {
      mountApp({ ...listSeven, history_delete: () => undefined });
      await fireEvent.click(toggle());
      await openSeven();
      expect(document.querySelectorAll(".message")).toHaveLength(4);

      await fireEvent.click(within(nav()).getByRole("button", { name: "Opciones de Siete" }));
      await fireEvent.click(within(nav()).getByRole("button", { name: "Borrar" }));
      await fireEvent.click(within(nav()).getByRole("button", { name: "Confirmar borrado" }));

      await waitFor(() => expect(document.querySelectorAll(".message")).toHaveLength(0));
      expect(conversationTitle()).toBeNull();
    });

    it("app_chat_sin_conversaciones_queda_vacia", async () => {
      const tauri = mountApp();
      await goTo("Chat");

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Chat");
      await waitFor(() => expect(tauri.callsTo("history_list")).toHaveLength(2));
      expect(document.querySelectorAll(".message")).toHaveLength(0);
      expect(tauri.callsTo("history_open")).toHaveLength(0);
    });
  });
});
