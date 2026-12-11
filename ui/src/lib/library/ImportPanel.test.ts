import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ImportPanel from "./ImportPanel.svelte";
import { mockTauri, type Routes, settle } from "./test-support";

afterEach(() => {
  cleanup();
  clearMocks();
});

const SOURCE = "D:\\descargas\\m.gguf";
const PROGRESS_EVENT = "library://import-progress";

function routes(overrides: Routes = {}): Routes {
  return { "plugin:dialog|open": () => SOURCE, library_import: () => null, ...overrides };
}

function pendingImport(): { release: () => void; route: Routes } {
  let release: () => void = () => {};
  const route: Routes = {
    library_import: () =>
      new Promise<null>((resolve) => {
        release = () => resolve(null);
      }),
  };
  return { release: () => release(), route };
}

async function chooseFile(): Promise<void> {
  await fireEvent.click(screen.getByRole("button", { name: "Importar" }));
  await settle();
}

describe("Importar un modelo", () => {
  it("importar_es_boton_primario", () => {
    mockTauri(routes());
    render(ImportPanel, { onImported: vi.fn() });

    expect(screen.getByRole("button", { name: "Importar" })).toHaveClass("button-primary");
  });

  it("eleccion_agrupada", async () => {
    mockTauri(routes());
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();

    const copy = await screen.findByRole("button", { name: "Copiar a la biblioteca" });
    const reference = screen.getByRole("button", { name: "Usar en su ubicación" });
    const group = screen.getByRole("group", { name: "¿Cómo quieres importar «m.gguf»?" });
    const cancel = within(group).getByRole("button", { name: "Cancelar importación" });
    expect(within(group).getByRole("button", { name: "Copiar a la biblioteca" })).toBe(copy);
    expect(within(group).getByRole("button", { name: "Usar en su ubicación" })).toBe(reference);
    expect(copy).toHaveClass("button-primary");
    expect(reference).toHaveClass("button-secondary");
    expect(cancel).toHaveClass("button-secondary");
  });

  it("error_de_importacion_con_clase", async () => {
    mockTauri(routes({ library_import: () => Promise.reject({ code: "Io", message: "fallo" }) }));
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Usar en su ubicación" }));

    expect(await screen.findByRole("alert")).toHaveClass("error-text");
  });

  it("importar_por_referencia", async () => {
    const onImported = vi.fn();
    const tauri = mockTauri(routes());
    render(ImportPanel, { onImported });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Usar en su ubicación" }));
    await settle();

    expect(tauri.callsTo("library_import").map((call) => call.args)).toEqual([
      { path: SOURCE, mode: "reference" },
    ]);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it("importar_copiando", async () => {
    const onImported = vi.fn();
    const tauri = mockTauri(routes());
    render(ImportPanel, { onImported });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));
    await settle();

    expect(tauri.callsTo("library_import").map((call) => call.args)).toEqual([
      { path: SOURCE, mode: "copy" },
    ]);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it("el_selector_filtra_por_gguf_y_el_modo_muestra_el_nombre", async () => {
    const tauri = mockTauri(routes());
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();

    expect(tauri.callsTo("plugin:dialog|open")[0].args).toEqual({
      options: { directory: false, multiple: false, filters: [{ name: "GGUF", extensions: ["gguf"] }] },
    });
    expect(screen.getByText("¿Cómo quieres importar «m.gguf»?")).toBeInTheDocument();
  });

  it("selector_cancelado_no_importa", async () => {
    const tauri = mockTauri(routes({ "plugin:dialog|open": () => null }));
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();

    expect(screen.queryByRole("button", { name: "Copiar a la biblioteca" })).not.toBeInTheDocument();
    expect(tauri.callsTo("library_import")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Importar" })).toBeEnabled();
  });

  it("cancelar_la_eleccion_de_modo_no_importa", async () => {
    const onImported = vi.fn();
    const tauri = mockTauri(routes());
    render(ImportPanel, { onImported });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Cancelar importación" }));

    expect(screen.queryByRole("button", { name: "Copiar a la biblioteca" })).not.toBeInTheDocument();
    expect(tauri.callsTo("library_import")).toHaveLength(0);
    expect(onImported).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Importar" })).toBeEnabled();
  });

  it("importar_copiando_muestra_progreso", async () => {
    const pending = pendingImport();
    const tauri = mockTauri(routes(pending.route));
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));
    await settle();
    tauri.emit(PROGRESS_EVENT, { copied: 50, total: 100 });

    const bar = await screen.findByRole("progressbar", { name: "Progreso de la importación" });
    expect(bar).toHaveAttribute("value", "50");
    expect(bar).toHaveAttribute("max", "100");
    expect(bar).not.toHaveAttribute("style");

    pending.release();
    await settle();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("importar_deshabilita_el_boton_mientras_dura", async () => {
    const pending = pendingImport();
    mockTauri(routes(pending.route));
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Usar en su ubicación" }));
    await settle();
    expect(screen.getByRole("button", { name: "Importar" })).toBeDisabled();

    pending.release();
    await settle();
    expect(screen.getByRole("button", { name: "Importar" })).toBeEnabled();
  });

  it("no_abre_dos_selectores_a_la_vez", async () => {
    const tauri = mockTauri(routes({ "plugin:dialog|open": () => new Promise(() => {}) }));
    render(ImportPanel, { onImported: vi.fn() });

    const button = screen.getByRole("button", { name: "Importar" });
    await fireEvent.click(button);
    await fireEvent.click(button);
    await settle();

    expect(tauri.callsTo("plugin:dialog|open")).toHaveLength(1);
    expect(button).toBeDisabled();
  });

  it("importar_error_ya_existe", async () => {
    const onImported = vi.fn();
    mockTauri(
      routes({
        library_import: () =>
          Promise.reject({ code: "AlreadyExists", message: "Ya existe un modelo con ese nombre" }),
      }),
    );
    render(ImportPanel, { onImported });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe un modelo con ese nombre");
    expect(onImported).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Importar" })).toBeEnabled();
  });

  it("el_error_anterior_desaparece_al_reintentar", async () => {
    let failNext = true;
    mockTauri(
      routes({
        library_import: () => {
          if (!failNext) return null;
          failNext = false;
          return Promise.reject({ code: "AlreadyExists", message: "Ya existe" });
        },
      }),
    );
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Usar en su ubicación" }));
    await screen.findByRole("alert");
    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Usar en su ubicación" }));
    await settle();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("libera_el_oyente_de_progreso_al_terminar_bien", async () => {
    const pending = pendingImport();
    const tauri = mockTauri(routes(pending.route));
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));
    await settle();
    expect(tauri.activeListeners(PROGRESS_EVENT)).toBe(1);

    pending.release();
    await settle();
    expect(tauri.activeListeners(PROGRESS_EVENT)).toBe(0);
  });

  it("libera_el_oyente_de_progreso_al_fallar", async () => {
    const tauri = mockTauri(
      routes({ library_import: () => Promise.reject({ code: "InsufficientSpace", message: "Sin espacio" }) }),
    );
    render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));
    await screen.findByRole("alert");

    expect(tauri.activeListeners(PROGRESS_EVENT)).toBe(0);
  });

  it("libera_el_oyente_de_progreso_al_desmontar_en_plena_importacion", async () => {
    const pending = pendingImport();
    const tauri = mockTauri(routes(pending.route));
    const { unmount } = render(ImportPanel, { onImported: vi.fn() });

    await chooseFile();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));
    await settle();
    expect(tauri.activeListeners(PROGRESS_EVENT)).toBe(1);

    unmount();

    expect(tauri.activeListeners(PROGRESS_EVENT)).toBe(0);
  });
});
