import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import type { DownloadSnapshot, UnitState } from "../lib/downloads/types";
import { mockTauri, type Routes, settle as settleTauri } from "../lib/library/test-support";
import type { GgufSummary, LibraryEntry } from "../lib/library/types";
import Library from "./Library.svelte";

afterEach(() => {
  cleanup();
  clearMocks();
});

const TEMPLATE = "{% for m in messages %}{{ m.content }}{% endfor %}";

function summary(overrides: Partial<GgufSummary> = {}): GgufSummary {
  return {
    version: 3,
    architecture: "llama",
    name: "Mistral 7B Instruct",
    context_length: 4096,
    block_count: 32,
    parameter_count: 7_241_732_096,
    size_label: "7B",
    quantization: "Q4_K_M",
    chat_template: TEMPLATE,
    split: null,
    tensor_count: 291,
    ...overrides,
  };
}

function readyEntry(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    id: "C:\\models\\mistral-7b-Q4_K_M.gguf",
    display_name: "mistral-7b-Q4_K_M",
    origin: "Local",
    files: ["C:\\models\\mistral-7b-Q4_K_M.gguf"],
    total_bytes: 4_402_341_478,
    shards: 3,
    summary: summary(),
    status: "Ready",
    ...overrides,
  };
}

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
      if (cmd === "library_models_dir") return { path: "C:\\models", is_default: true };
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

function dataRows(): HTMLElement[] {
  return screen.getAllByRole("row").slice(1);
}

describe("Biblioteca", () => {
  it("muestra_una_fila_por_modelo", async () => {
    mockList(() => [readyEntry(), invalidEntry()]);
    render(Library);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Biblioteca");
    await screen.findByText("mistral-7b-Q4_K_M");
    const rows = dataRows();
    expect(rows).toHaveLength(2);
    const first = within(rows[0]);
    for (const text of ["mistral-7b-Q4_K_M", "llama", "7,2 B", "Q4_K_M", "4096", "4,1 GiB", "3"]) {
      expect(first.getByText(text)).toBeInTheDocument();
    }
    expect(within(rows[1]).getByText("roto")).toBeInTheDocument();
  });

  it("parametros_cero_muestra_size_label", async () => {
    mockList(() => [readyEntry({ summary: summary({ parameter_count: 0, size_label: "7B" }) })]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(within(dataRows()[0]).getByText("7B")).toBeInTheDocument();
  });

  it("fila_invalida_muestra_motivo", async () => {
    mockList(() => [invalidEntry()]);
    render(Library);

    await screen.findByText("roto");
    expect(dataRows()[0]).toHaveTextContent("fichero truncado");
  });

  it("fila_incompleta_muestra_shards_que_faltan", async () => {
    mockList(() => [readyEntry({ status: { Incomplete: { missing: [2] } } })]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(dataRows()[0]).toHaveTextContent("falta el shard 2");
  });

  it("fila_perdida_avisa_de_que_el_fichero_no_existe", async () => {
    mockList(() => [readyEntry({ status: "Missing" })]);
    render(Library);

    await screen.findByText("mistral-7b-Q4_K_M");
    expect(dataRows()[0]).toHaveTextContent("El fichero ya no existe");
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
    expect(within(dataRows()[0]).getAllByText("—")).toHaveLength(4);
    expect(screen.getByText("Sin plantilla de chat")).toBeInTheDocument();
  });

  it("estado_cargando_antes_de_la_respuesta", async () => {
    mockList(() => new Promise(() => {}));
    render(Library);

    expect(await screen.findByText("Cargando biblioteca…")).toBeInTheDocument();
  });

  it("estado_vacio_con_boton_importar", async () => {
    mockList(() => []);
    render(Library);

    expect(await screen.findByText("No hay modelos en la biblioteca")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar" })).toBeInTheDocument();
  });

  it("error_al_listar_se_muestra", async () => {
    mockList(() => Promise.reject({ code: "Io", message: "Error de acceso al disco" }));
    render(Library);

    expect(await screen.findByRole("alert")).toHaveTextContent("Error de acceso al disco");
  });

  it("detalle_muestra_plantilla_de_chat", async () => {
    mockList(() => [readyEntry()]);
    render(Library);

    expect(screen.queryByText(TEMPLATE)).not.toBeInTheDocument();
    await fireEvent.click(await screen.findByRole("button", { name: "mistral-7b-Q4_K_M" }));

    const template = screen.getByText(TEMPLATE);
    expect(template.tagName).toBe("PRE");
    expect(template.closest("details")).not.toBeNull();
    expect(screen.getByText("Mistral 7B Instruct")).toBeInTheDocument();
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
    const calls = mockList(() => []);
    const { unmount } = render(Library);
    await screen.findByText("No hay modelos en la biblioteca");
    await settle();

    unmount();
    await emit("downloads://state", download("Completed"));

    expect(listCalls(calls)).toBe(1);
  });
});

const CONFIRM = "plugin:dialog|message";

function actionRoutes(entries: () => LibraryEntry[], overrides: Routes = {}): Routes {
  return {
    library_list: entries,
    library_models_dir: () => ({ path: "C:\\models", is_default: true }),
    ...overrides,
  };
}

async function clickIn(row: HTMLElement, name: string): Promise<void> {
  await fireEvent.click(within(row).getByRole("button", { name }));
  await settleTauri();
}

describe("Biblioteca: acciones", () => {
  it("borrar_pide_confirmacion", async () => {
    const tauri = mockTauri(actionRoutes(() => [readyEntry()], { [CONFIRM]: () => "Cancelar" }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(dataRows()[0], "Borrar");

    expect(tauri.callsTo(CONFIRM)).toHaveLength(1);
    expect(tauri.callsTo("library_delete")).toHaveLength(0);
  });

  it("confirmacion_de_borrado_indica_nombre_ficheros_y_tamano", async () => {
    const files = ["a-00001-of-00003.gguf", "a-00002-of-00003.gguf", "a-00003-of-00003.gguf"];
    const tauri = mockTauri(actionRoutes(() => [readyEntry({ files })], { [CONFIRM]: () => "Cancelar" }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(dataRows()[0], "Borrar");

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

    await clickIn(dataRows()[0], "Borrar");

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

    await clickIn(dataRows()[0], "Borrar");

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

    await clickIn(dataRows()[0], "Borrar");

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron borrar todos los ficheros");
    expect(tauri.callsTo("library_list")).toHaveLength(2);
  });

  it("abrir_carpeta_pasa_id", async () => {
    const entry = readyEntry({ files: ["C:\\models\\parte-1.gguf", "C:\\models\\parte-2.gguf"] });
    const tauri = mockTauri(actionRoutes(() => [entry], { library_reveal: () => null }));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(dataRows()[0], "Abrir carpeta");

    expect(tauri.callsTo("library_reveal").map((call) => call.args)).toEqual([
      { id: "C:\\models\\mistral-7b-Q4_K_M.gguf" },
    ]);
  });

  it("abrir_carpeta_oculto_si_falta", async () => {
    mockTauri(actionRoutes(() => [readyEntry({ status: "Missing" })]));
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    expect(within(dataRows()[0]).queryByRole("button", { name: "Abrir carpeta" })).not.toBeInTheDocument();
    expect(within(dataRows()[0]).getByRole("button", { name: "Borrar" })).toBeInTheDocument();
  });

  it("abrir_carpeta_con_error_lo_muestra", async () => {
    mockTauri(
      actionRoutes(() => [readyEntry()], {
        library_reveal: () => Promise.reject({ code: "UnknownModel", message: "El modelo ya no está" }),
      }),
    );
    render(Library);
    await screen.findByText("mistral-7b-Q4_K_M");

    await clickIn(dataRows()[0], "Abrir carpeta");

    expect(await screen.findByRole("alert")).toHaveTextContent("El modelo ya no está");
  });

  it("cambiar_el_directorio_recarga_la_lista", async () => {
    const tauri = mockTauri(
      actionRoutes(() => [], {
        "plugin:dialog|open": () => "D:\\modelos",
        library_set_models_dir: () => ({ path: "D:\\modelos", is_default: false }),
      }),
    );
    render(Library);
    await screen.findByText("No hay modelos en la biblioteca");

    await fireEvent.click(await screen.findByRole("button", { name: "Cambiar" }));
    await settleTauri();

    expect(tauri.callsTo("library_list")).toHaveLength(2);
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
});
