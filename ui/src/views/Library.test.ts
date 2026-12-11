import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import type { DownloadSnapshot, UnitState } from "../lib/downloads/types";
import {
  entryFixture as readyEntry,
  mockTauri,
  type Routes,
  settle as settleTauri,
  summaryFixture as summary,
} from "../lib/library/test-support";
import type { LibraryEntry } from "../lib/library/types";
import Library from "./Library.svelte";

afterEach(() => {
  cleanup();
  clearMocks();
});

const TEMPLATE = "{% for m in messages %}{{ m.content }}{% endfor %}";

function invalidEntry(): LibraryEntry {
  return {
    id: "C:\\models\\roto.gguf",
    display_name: "roto",
    origin: "Local",
    files: ["C:\\models\\roto.gguf"],
    total_bytes: 2048,
    shards: 1,
    summary: null,
    status: { Invalid: { reason: "fichero truncado" } },
  };
}

function download(state: UnitState): DownloadSnapshot {
  return {
    id: 1,
    version: 1,
    repo_id: "ana/modelo-GGUF",
    revision: "9217aaaa",
    display_name: "modelo",
    state,
    total_bytes: 1024,
    files: [],
  };
}

function mockList(respond: () => unknown): string[] {
  const calls: string[] = [];
  mockIPC(
    (cmd) => {
      calls.push(cmd);
      return cmd === "library_list" ? respond() : undefined;
    },
    { shouldMockEvents: true },
  );
  return calls;
}

function listCalls(calls: string[]): number {
  return calls.filter((cmd) => cmd === "library_list").length;
}

// `listen` se resuelve en microtareas del mock: tras ellas el oyente ya está registrado.
async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
}

function cards(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Modelos" })).getAllByRole("listitem");
}

describe("Biblioteca", () => {
  it("muestra_una_tarjeta_por_modelo", async () => {
    mockList(() => [readyEntry(), invalidEntry()]);
    render(Library);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Biblioteca");
    await screen.findByText("mistral-7b-Q4_K_M");
    const list = cards();
    expect(list).toHaveLength(2);
    const first = within(list[0]);
    for (const text of ["mistral-7b-Q4_K_M", "llama · 7,2 B", "Q4_K_M", "4,1 GiB"]) {
      expect(first.getByText(text)).toBeInTheDocument();
    }
    expect(within(list[1]).getByText("roto")).toBeInTheDocument();
  });

  it("parametros_cero_muestra_size_label", async () => {
    mockList(() => [readyEntry({ summary: summary({ parameter_count: 0, size_label: "7B" }) })]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(within(cards()[0]).getByText("llama · 7B")).toBeInTheDocument();
  });

  it("tarjeta_invalida_muestra_motivo", async () => {
    mockList(() => [invalidEntry()]);
    render(Library);

    await screen.findByText("roto");
    expect(cards()[0]).toHaveTextContent("No válido: fichero truncado");
  });

  it("tarjeta_incompleta_muestra_shards_que_faltan", async () => {
    mockList(() => [readyEntry({ status: { Incomplete: { missing: [2] } } })]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(cards()[0]).toHaveTextContent("Incompleto: falta el shard 2");
  });

  it("tarjeta_perdida_avisa_de_que_el_fichero_no_existe", async () => {
    mockList(() => [readyEntry({ status: "Missing" })]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(cards()[0]).toHaveTextContent("El fichero ya no existe");
  });

  it("tolera_campos_nulos_del_resumen", async () => {
    const bare = summary({
      architecture: null,
      name: null,
      context_length: null,
      parameter_count: 0,
      size_label: null,
      quantization: null,
      chat_template: null,
    });
    mockList(() => [readyEntry({ summary: bare })]);
    render(Library);

    await fireEvent.click(await screen.findByRole("button", { name: "mistral-7b-Q4_K_M" }));
    expect(cards()[0].querySelector(".chip")).toBeNull();
    const detail = within(screen.getByRole("dialog", { name: "mistral-7b-Q4_K_M" }));
    expect(detail.getAllByText("—")).toHaveLength(5);
    expect(detail.getByText("Sin plantilla de chat")).toBeInTheDocument();
  });

  it("estado_cargando_antes_de_la_respuesta", async () => {
    mockList(() => new Promise(() => {}));
    render(Library);

    expect(await screen.findByText("Cargando biblioteca…")).toHaveClass("empty-state");
  });

  it("estado_vacio_con_boton_importar", async () => {
    mockList(() => []);
    render(Library);

    expect(await screen.findByText("No hay modelos en la biblioteca")).toHaveClass("empty-state");
    expect(screen.getByRole("button", { name: "Importar" })).toBeInTheDocument();
  });

  it("error_al_listar_se_muestra", async () => {
    mockList(() => Promise.reject({ code: "Io", message: "Error de acceso al disco" }));
    render(Library);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Error de acceso al disco");
    expect(alert).toHaveClass("error-text");
  });

  it("cabecera_con_titulo_e_importar", async () => {
    mockList(() => []);
    render(Library);

    await screen.findByText("No hay modelos en la biblioteca");
    const header = screen.getByRole("heading", { level: 1, name: "Biblioteca" }).closest("header");
    expect(header).not.toBeNull();
    expect(screen.getByRole("button", { name: "Importar" }).closest("header")).toBe(header);
  });

  it("biblioteca_sin_directorio_de_modelos", async () => {
    const calls = mockList(() => [readyEntry()]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(screen.queryByRole("region", { name: "Directorio de modelos" })).not.toBeInTheDocument();
    expect(calls).not.toContain("library_models_dir");
  });

  it("detalle_muestra_plantilla_de_chat", async () => {
    mockList(() => [readyEntry()]);
    render(Library);

    expect(screen.queryByText(TEMPLATE)).not.toBeInTheDocument();
    await fireEvent.click(await screen.findByRole("button", { name: "mistral-7b-Q4_K_M" }));

    const detail = within(screen.getByRole("dialog", { name: "mistral-7b-Q4_K_M" }));
    const template = detail.getByText(TEMPLATE);
    expect(template.tagName).toBe("PRE");
    expect(template.closest("details")).not.toBeNull();
    expect(detail.getByText("Mistral 7B Instruct")).toBeInTheDocument();
  });

  it("recarga_al_completar_una_descarga", async () => {
    const calls = mockList(() => []);
    render(Library);
    await screen.findByText("No hay modelos en la biblioteca");
    await settle();
    expect(listCalls(calls)).toBe(1);

    await emit("downloads://state", download("Completed"));
    await waitFor(() => expect(listCalls(calls)).toBe(2));

    await emit("downloads://state", download("Paused"));
    expect(listCalls(calls)).toBe(2);
  });

  it("recarga_obsoleta_no_pisa_la_lista", async () => {
    const resolvers: ((list: LibraryEntry[]) => void)[] = [];
    mockList(() => new Promise((resolve) => resolvers.push(resolve)));
    render(Library);
    await waitFor(() => expect(resolvers).toHaveLength(1));
    await settle();

    await emit("downloads://state", download("Completed"));
    await waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[1]([readyEntry({ display_name: "nuevo", id: "nuevo" })]);
    await screen.findByText("nuevo");
    resolvers[0]([readyEntry({ display_name: "viejo", id: "viejo" })]);

    await settle();
    expect(screen.queryByText("viejo")).not.toBeInTheDocument();
    expect(screen.getByText("nuevo")).toBeInTheDocument();
  });

  it("deja_de_escuchar_al_desmontar", async () => {
    const tauri = mockTauri({ library_list: () => [] });
    const { unmount } = render(Library);
    await screen.findByText("No hay modelos en la biblioteca");
    await settleTauri();
    expect(tauri.activeListeners("downloads://state")).toBe(1);

    unmount();

    expect(tauri.activeListeners("downloads://state")).toBe(0);
  });

  it("fallo_al_escuchar_persiste_tras_cargar", async () => {
    const calls: string[] = [];
    mockIPC((cmd) => {
      calls.push(cmd);
      if (cmd === "plugin:event|listen") return Promise.reject({ code: "Ipc", message: "Sin eventos" });
      if (cmd === "plugin:dialog|message") return "Borrar";
      return cmd === "library_list" ? [readyEntry()] : null;
    });
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Sin eventos");

    await fireEvent.click(screen.getByRole("button", { name: "Borrar mistral-7b-Q4_K_M" }));
    await waitFor(() => expect(listCalls(calls)).toBe(2));
    await settle();

    expect(screen.getByRole("alert")).toHaveTextContent("Sin eventos");
  });
});

const CONFIRM = "plugin:dialog|message";

function actionRoutes(entries: () => LibraryEntry[], overrides: Routes = {}): Routes {
  return {
    library_list: entries,
    ...overrides,
  };
}

async function clickIn(card: HTMLElement, name: string): Promise<void> {
  await fireEvent.click(within(card).getByRole("button", { name }));
  await settleTauri();
}

describe("Biblioteca: acciones", () => {
  it("borrar_pide_confirmacion", async () => {
    const tauri = mockTauri(actionRoutes(() => [readyEntry()], { [CONFIRM]: () => "Cancelar" }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(tauri.callsTo(CONFIRM)).toHaveLength(1);
    expect(tauri.callsTo("library_delete")).toHaveLength(0);
  });

  it("confirmacion_de_borrado_indica_nombre_ficheros_y_tamano", async () => {
    const files = ["a-00001-of-00003.gguf", "a-00002-of-00003.gguf", "a-00003-of-00003.gguf"];
    const tauri = mockTauri(actionRoutes(() => [readyEntry({ files })], { [CONFIRM]: () => "Cancelar" }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(tauri.callsTo(CONFIRM)[0].args.message).toBe(
      "¿Borrar «mistral-7b-Q4_K_M» del disco? Se borrarán 3 ficheros (4,1 GiB).",
    );
  });

  it("borrar_confirmado_invoca_y_recarga", async () => {
    let models = [readyEntry()];
    const tauri = mockTauri(
      actionRoutes(() => models, {
        [CONFIRM]: () => "Borrar",
        library_delete: () => {
          models = [];
          return null;
        },
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(await screen.findByText("No hay modelos en la biblioteca")).toBeInTheDocument();
    expect(tauri.callsTo("library_delete").map((call) => call.args)).toEqual([
      { id: "C:\\models\\mistral-7b-Q4_K_M.gguf" },
    ]);
    const order = tauri.calls
      .map((call) => call.cmd)
      .filter((cmd) => cmd === "library_list" || cmd === "library_delete");
    expect(order).toEqual(["library_list", "library_delete", "library_list"]);
  });

  it("confirmacion_de_referencia_avisa_que_no_borra_fichero", async () => {
    const referenced = readyEntry({ origin: "Referenced", files: ["D:\\x\\m.gguf"] });
    const tauri = mockTauri(actionRoutes(() => [referenced], { [CONFIRM]: () => "Cancelar" }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(tauri.callsTo(CONFIRM)[0].args.message).toBe(
      "¿Quitar «mistral-7b-Q4_K_M» de la biblioteca? Solo se quitará de la lista: no se borrará el fichero de su ubicación (1 fichero, 4,1 GiB).",
    );
  });

  it("borrado_parcial_muestra_error_y_recarga", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [readyEntry()], {
        [CONFIRM]: () => "Borrar",
        library_delete: () =>
          Promise.reject({ code: "PartialDelete", message: "No se pudieron borrar todos los ficheros" }),
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron borrar todos los ficheros");
    expect(tauri.callsTo("library_list")).toHaveLength(2);
  });

  it("borrar_dos_veces_solo_borra_una", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [readyEntry()], {
        [CONFIRM]: () => "Borrar",
        library_delete: () => new Promise(() => {}),
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");
    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(tauri.callsTo("library_delete")).toHaveLength(1);
    expect(tauri.callsTo(CONFIRM)).toHaveLength(1);
  });

  it("confirmacion_que_falla_avisa", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [readyEntry()], {
        [CONFIRM]: () => Promise.reject({ code: "Dialog", message: "No se pudo abrir el diálogo" }),
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo abrir el diálogo");
    expect(tauri.callsTo("library_delete")).toHaveLength(0);
  });

  it("aviso_de_borrado_parcial_sobrevive_a_recargas", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [readyEntry()], {
        [CONFIRM]: () => "Borrar",
        library_delete: () => Promise.reject({ code: "PartialDelete", message: "P" }),
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");
    expect(await screen.findByRole("alert")).toHaveTextContent("P");
    tauri.emit("downloads://state", download("Completed"));
    await waitFor(() => expect(tauri.callsTo("library_list")).toHaveLength(3));
    await settleTauri();

    expect(screen.getByRole("alert")).toHaveTextContent("P");
  });

  it("error_de_accion_se_limpia_en_la_siguiente", async () => {
    let attempts = 0;
    mockTauri(
      actionRoutes(() => [readyEntry()], {
        library_reveal: () => {
          attempts += 1;
          return attempts === 1 ? Promise.reject({ code: "Io", message: "No se pudo abrir" }) : null;
        },
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Abrir carpeta de mistral-7b-Q4_K_M");
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo abrir");
    await clickIn(cards()[0], "Abrir carpeta de mistral-7b-Q4_K_M");

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("abrir_carpeta_pasa_id", async () => {
    const entry = readyEntry({ files: ["C:\\models\\parte-1.gguf", "C:\\models\\parte-2.gguf"] });
    const tauri = mockTauri(actionRoutes(() => [entry], { library_reveal: () => null }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Abrir carpeta de mistral-7b-Q4_K_M");

    expect(tauri.callsTo("library_reveal").map((call) => call.args)).toEqual([
      { id: "C:\\models\\mistral-7b-Q4_K_M.gguf" },
    ]);
  });

  it("abrir_carpeta_oculto_si_falta", async () => {
    mockTauri(actionRoutes(() => [readyEntry({ status: "Missing" })]));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    expect(within(cards()[0]).queryByRole("button", { name: "Abrir carpeta de mistral-7b-Q4_K_M" })).not.toBeInTheDocument();
    expect(within(cards()[0]).getByRole("button", { name: "Borrar mistral-7b-Q4_K_M" })).toBeInTheDocument();
  });

  it("abrir_carpeta_con_error_lo_muestra", async () => {
    mockTauri(
      actionRoutes(() => [readyEntry()], {
        library_reveal: () => Promise.reject({ code: "UnknownModel", message: "El modelo ya no está" }),
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Abrir carpeta de mistral-7b-Q4_K_M");

    expect(await screen.findByRole("alert")).toHaveTextContent("El modelo ya no está");
  });

  it("importar_con_exito_recarga_la_lista", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [], { "plugin:dialog|open": () => "D:\\x\\m.gguf", library_import: () => null }),
    );
    render(Library);
    await screen.findByText("No hay modelos en la biblioteca");

    await fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    await settleTauri();
    await fireEvent.click(await screen.findByRole("button", { name: "Copiar a la biblioteca" }));
    await settleTauri();

    expect(tauri.callsTo("library_import")).toHaveLength(1);
    expect(tauri.callsTo("library_list")).toHaveLength(2);
  });

  it("acciones_no_seleccionan", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [readyEntry()], { [CONFIRM]: () => "Cancelar", library_reveal: () => null }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M");
    await clickIn(cards()[0], "Abrir carpeta de mistral-7b-Q4_K_M");

    expect(tauri.callsTo(CONFIRM)).toHaveLength(1);
    expect(tauri.callsTo("library_reveal")).toHaveLength(1);
    expect(screen.queryByText("Mistral 7B Instruct")).not.toBeInTheDocument();
  });

  it("vista_sin_style", async () => {
    mockTauri(actionRoutes(() => [readyEntry(), invalidEntry()]));
    const { container } = render(Library);

    await fireEvent.click(await screen.findByRole("button", { name: "mistral-7b-Q4_K_M" }));

    expect(screen.getByRole("dialog", { name: "mistral-7b-Q4_K_M" })).toBeInTheDocument();
    expect(container.querySelector("[style]")).toBeNull();
  });
});

const OPEN_NAME = "mistral-7b-Q4_K_M";

// Svelte asigna `inert` como propiedad del DOM; jsdom no la refleja como atributo.
function isInert(container: HTMLElement): boolean {
  return (container.querySelector(".library-content") as HTMLElement).inert === true;
}

async function openDetail(container: HTMLElement): Promise<HTMLElement> {
  const trigger = await screen.findByRole("button", { name: OPEN_NAME });
  await fireEvent.click(trigger);
  expect(isInert(container)).toBe(true);
  return trigger;
}

function expectClosedWithFocusOn(container: HTMLElement, trigger: HTMLElement): void {
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(isInert(container)).toBe(false);
  expect(document.activeElement).toBe(trigger);
}

describe("Biblioteca: panel de detalle", () => {
  it("abrir_detalle_vuelve_inerte_el_resto", async () => {
    mockTauri(actionRoutes(() => [readyEntry()]));
    const { container } = render(Library);

    await openDetail(container);

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(isInert(container)).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cerrar detalle" }));
  });

  it("cerrar_con_boton_devuelve_el_foco", async () => {
    mockTauri(actionRoutes(() => [readyEntry()]));
    const { container } = render(Library);
    const trigger = await openDetail(container);

    await fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    await settleTauri();

    expectClosedWithFocusOn(container, trigger);
  });

  it("cerrar_con_escape_devuelve_el_foco", async () => {
    mockTauri(actionRoutes(() => [readyEntry()]));
    const { container } = render(Library);
    const trigger = await openDetail(container);

    await fireEvent.keyDown(window, { key: "Escape" });
    await settleTauri();

    expectClosedWithFocusOn(container, trigger);
  });

  it("cerrar_con_velo", async () => {
    mockTauri(actionRoutes(() => [readyEntry()]));
    const { container } = render(Library);
    const trigger = await openDetail(container);

    const scrim = container.querySelector(".drawer-scrim");
    expect(scrim).not.toBeNull();
    await fireEvent.click(scrim as Element);
    await settleTauri();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("otras_teclas_no_cierran_el_panel", async () => {
    mockTauri(actionRoutes(() => [readyEntry()]));
    const { container } = render(Library);
    await openDetail(container);

    await fireEvent.keyDown(window, { key: "Enter" });
    await settleTauri();

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("escape_sin_panel_no_hace_nada", async () => {
    const tauri = mockTauri(actionRoutes(() => [readyEntry()]));
    render(Library);
    await screen.findByText(OPEN_NAME);

    await fireEvent.keyDown(window, { key: "Escape" });
    await settleTauri();

    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
    expect(cards()).toHaveLength(1);
    expect(tauri.callsTo("library_list")).toHaveLength(1);
  });

  it("recarga_mantiene_el_detalle_abierto", async () => {
    let models = [readyEntry()];
    const calls = mockList(() => models);
    const { container } = render(Library);
    await openDetail(container);
    await settle();

    models = [readyEntry({ display_name: "mistral-nuevo" })];
    await emit("downloads://state", download("Completed"));

    expect(await screen.findByRole("dialog", { name: "mistral-nuevo" })).toBeInTheDocument();
    expect(listCalls(calls)).toBe(2);
  });

  it("detalle_se_cierra_si_el_modelo_desaparece", async () => {
    let models = [readyEntry()];
    mockList(() => models);
    const { container } = render(Library);
    await openDetail(container);
    await settle();

    models = [];
    await emit("downloads://state", download("Completed"));
    await screen.findByText("No hay modelos en la biblioteca");
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
    expect(isInert(container)).toBe(false);
    const title = screen.getByRole("heading", { level: 1, name: "Biblioteca" });
    await waitFor(() => expect(document.activeElement).toBe(title));

    models = [readyEntry()];
    await emit("downloads://state", download("Completed"));
    await screen.findByRole("button", { name: OPEN_NAME });
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
  });
});
