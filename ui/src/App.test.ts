import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App.svelte";
import { mockTauri } from "./lib/library/test-support";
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
  it("muestra_cinco_botones_de_navegacion", () => {
    render(App);
    expect(sectionButtons().map((b) => b.textContent?.trim())).toEqual([
      "Explorar",
      "Descargas",
      "Biblioteca",
      "Ejecutar",
      "Ajustes",
    ]);
  });

  it("app_sin_seccion_chat", () => {
    render(App);
    expect(within(nav()).queryByRole("button", { name: "Chat" })).toBeNull();
    expect(within(nav()).queryByRole("button", { name: "Mostrar conversaciones" })).toBeNull();
    expect(nav().textContent).not.toContain("Chat");
  });

  it("app_no_invoca_comandos_retirados", async () => {
    const tauri = mockTauri({
      library_list: () => [],
      library_models_dir: () => ({ path: "C:\\m", is_default: true }),
      server_status: () => "Stopped",
      server_logs: () => ({ lines: [], dropped: 0 }),
      runtime_hardware: () => null,
      runtime_status: () => "NotInstalled",
      hf_token_status: () => ({ present: false, user: null, invalid: false }),
      app_info: () => ({ name: "app-llama", version: "0.1.0" }),
    });
    render(App);
    for (const { label } of SECTIONS) {
      await fireEvent.click(within(nav()).getByRole("button", { name: label }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(label);
    }
    const retired = tauri.calls.filter(
      (c) => c.cmd.startsWith("chat_") || c.cmd.startsWith("history_") || c.cmd === "server_running",
    );
    expect(retired).toEqual([]);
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
});
