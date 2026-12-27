import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryEntry } from "../lib/library/types";
import { mockTauri, type Routes, settle, type TauriMock } from "../lib/library/test-support";
import { defaultProfile, profileView } from "../lib/server/test-support";
import type { ActiveRuntime } from "../lib/runtime/types";
import type { FieldError, LogLine, LogsDto, ProfileView, ServerState } from "../lib/server/types";
import Run from "./Run.svelte";

const MODEL_ID = "C:\\models\\mistral-7b-Q4_K_M.gguf";
const ENDPOINT = "http://127.0.0.1:8080/v1";

let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
  clearMocks();
});

function readyEntry(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    id: MODEL_ID,
    display_name: "mistral-7b-Q4_K_M",
    origin: "Local",
    files: [MODEL_ID],
    total_bytes: 4_402_341_478,
    shards: 1,
    summary: null,
    status: "Ready",
    ...overrides,
  };
}

const RUNTIME: ActiveRuntime = {
  source: "External",
  backend: null,
  server_path: "C:\\llama\\llama-server.exe",
  version: { build: 1, commit: "abc1234" },
};

function line(seq: number, stream: LogLine["stream"] = "Stdout"): LogLine {
  return { seq, stream, text: `línea ${seq}` };
}

interface Scenario {
  state?: ServerState;
  logs?: LogsDto;
  runtime?: unknown;
  models?: LibraryEntry[];
  overrides?: Routes;
}

function mount(scenario: Scenario = {}, onNavigate: (id: string) => void = () => undefined): TauriMock {
  const tauri = mockTauri({
    library_list: () => scenario.models ?? [readyEntry()],
    runtime_status: () => scenario.runtime ?? { Ready: RUNTIME },
    server_status: () => scenario.state ?? "Stopped",
    server_logs: () => scenario.logs ?? { lines: [], dropped: 0 },
    profile_get: () => profileView(),
    ...scenario.overrides,
  });
  render(Run, { onNavigate });
  return tauri;
}

async function chooseModel(id: string = MODEL_ID): Promise<void> {
  await screen.findByRole("option", { name: "mistral-7b-Q4_K_M" });
  await fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: id } });
  await waitFor(() => expect(screen.getByLabelText("Contexto")).toBeInTheDocument());
}

const startButton = () => screen.getByRole("button", { name: "Iniciar" });
const stopButton = () => screen.getByRole("button", { name: "Parar" });

describe("Ejecutar: perfil", () => {
  it("vista_sin_modelo_muestra_panel_vacio", async () => {
    const tauri = mount();
    await screen.findByRole("option", { name: "mistral-7b-Q4_K_M" });

    expect(screen.getByText("Elige un modelo para editar su perfil")).toBeInTheDocument();
    expect(tauri.callsTo("profile_get")).toHaveLength(0);
  });

  it("formulario_muestra_defectos", async () => {
    mount();
    await chooseModel();

    expect(screen.getByLabelText("Contexto")).toHaveValue(8192);
    expect(screen.getByLabelText("Capas en GPU")).toHaveDisplayValue("auto");
    expect(screen.getByLabelText("Hilos")).toHaveDisplayValue("auto");
    expect(screen.getByLabelText("Lote")).toHaveValue(2048);
    expect(screen.getByLabelText("Puerto")).toHaveValue(8080);
    expect(screen.getByLabelText("Flash attention")).toHaveDisplayValue("auto");
    expect(screen.getByLabelText("Plantilla")).toHaveDisplayValue("La del modelo");
    expect(screen.getByLabelText("Temperatura")).toHaveValue(0.8);
    expect(screen.getByLabelText("Top-p")).toHaveValue(0.95);
    expect(screen.queryByLabelText("Número de capas")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Número de hilos")).not.toBeInTheDocument();
  });

  it("formulario_muestra_valores_numericos_y_plantilla_del_perfil", async () => {
    const profile = defaultProfile({
      n_gpu_layers: { Exact: 20 },
      threads: 6,
      flash_attn: "On",
      chat_template: "llama3",
    });
    mount({ overrides: { profile_get: () => profileView({ profile }) } });
    await chooseModel();

    expect(screen.getByLabelText("Capas en GPU")).toHaveDisplayValue("número");
    expect(screen.getByLabelText("Número de capas")).toHaveValue(20);
    expect(screen.getByLabelText("Hilos")).toHaveDisplayValue("número");
    expect(screen.getByLabelText("Número de hilos")).toHaveValue(6);
    expect(screen.getByLabelText("Flash attention")).toHaveDisplayValue("on");
    expect(screen.getByLabelText("Plantilla")).toHaveDisplayValue("llama3");
  });

  it("formulario_muestra_error_de_campo", async () => {
    const errors: FieldError[] = [{ field: "top_p", reason: "top_p debe estar entre 0 y 1" }];
    mount({ overrides: { profile_save: () => errors } });
    await chooseModel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(screen.getByLabelText("Top-p")).toHaveAccessibleDescription("top_p debe estar entre 0 y 1");
    expect(screen.getByLabelText("Puerto")).not.toHaveAccessibleDescription();
  });

  it("formulario_guardado_sin_errores", async () => {
    const tauri = mount({ overrides: { profile_save: () => [] } });
    await chooseModel();
    await fireEvent.input(screen.getByLabelText("Contexto"), { target: { value: "4096" } });
    await fireEvent.change(screen.getByLabelText("Capas en GPU"), { target: { value: "Exact" } });
    await fireEvent.input(screen.getByLabelText("Número de capas"), { target: { value: "20" } });
    await fireEvent.change(screen.getByLabelText("Hilos"), { target: { value: "Exact" } });
    await fireEvent.input(screen.getByLabelText("Número de hilos"), { target: { value: "4" } });
    await fireEvent.change(screen.getByLabelText("Flash attention"), { target: { value: "On" } });
    await fireEvent.change(screen.getByLabelText("Plantilla"), { target: { value: "chatml" } });

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(tauri.callsTo("profile_save").map((call) => call.args)).toEqual([
      {
        modelId: MODEL_ID,
        profile: defaultProfile({
          ctx_size: 4096,
          n_gpu_layers: { Exact: 20 },
          threads: 4,
          flash_attn: "On",
          chat_template: "chatml",
        }),
      },
    ]);
    expect(screen.queryByText(/Los cambios se aplicarán/)).not.toBeInTheDocument();
  });

  it("volver_a_auto_y_a_la_del_modelo_envia_valores_nulos", async () => {
    const profile = defaultProfile({ n_gpu_layers: { Exact: 20 }, threads: 6, chat_template: "gemma" });
    const tauri = mount({ overrides: { profile_get: () => profileView({ profile }), profile_save: () => [] } });
    await chooseModel();
    await fireEvent.change(screen.getByLabelText("Capas en GPU"), { target: { value: "All" } });
    await fireEvent.change(screen.getByLabelText("Hilos"), { target: { value: "Auto" } });
    await fireEvent.change(screen.getByLabelText("Plantilla"), { target: { value: "" } });

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(tauri.callsTo("profile_save")[0].args).toEqual({
      modelId: MODEL_ID,
      profile: defaultProfile({ n_gpu_layers: "All", threads: null, chat_template: null }),
    });
  });

  it("aviso_de_reinicio_con_servidor_en_marcha", async () => {
    mount({ state: { Ready: { port: 8080 } }, overrides: { profile_save: () => [] } });
    await chooseModel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));

    expect(await screen.findByText("Los cambios se aplicarán al reiniciar el servidor")).toBeInTheDocument();
  });

  it("sin_aviso_de_reinicio_si_el_guardado_falla_validacion", async () => {
    mount({
      state: { Ready: { port: 8080 } },
      overrides: { profile_save: () => [{ field: "port", reason: "puerto no válido" }] },
    });
    await chooseModel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(screen.queryByText(/Los cambios se aplicarán/)).not.toBeInTheDocument();
  });

  it("guardar_con_fallo_de_ipc_muestra_el_mensaje", async () => {
    mount({
      overrides: { profile_save: () => Promise.reject({ code: "Io", message: "Error de acceso al disco" }) },
    });
    await chooseModel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Error de acceso al disco");
  });

  it("restablecer_muestra_el_perfil_por_defecto_y_limpia_errores", async () => {
    let saved = defaultProfile({ ctx_size: 4096 });
    const tauri = mount({
      overrides: {
        profile_get: () => profileView({ profile: saved }),
        profile_save: () => [{ field: "top_p", reason: "top_p debe estar entre 0 y 1" }],
        profile_reset: () => {
          saved = defaultProfile();
          return profileView({ profile: saved });
        },
      },
    });
    await chooseModel();
    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();
    expect(screen.getByLabelText("Top-p")).toHaveAccessibleDescription("top_p debe estar entre 0 y 1");

    await fireEvent.click(screen.getByRole("button", { name: "Restablecer" }));
    await settle();

    expect(tauri.callsTo("profile_reset").map((call) => call.args)).toEqual([{ modelId: MODEL_ID }]);
    expect(screen.getByLabelText("Contexto")).toHaveValue(8192);
    expect(screen.getByLabelText("Top-p")).not.toHaveAccessibleDescription();
  });

  it("perfil_que_falla_ofrece_reintentar", async () => {
    let attempts = 0;
    const tauri = mount({
      overrides: {
        profile_get: () => {
          attempts += 1;
          return attempts === 1
            ? Promise.reject({ code: "Io", message: "x" })
            : profileView();
        },
      },
    });
    await screen.findByRole("option", { name: "mistral-7b-Q4_K_M" });
    await fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: MODEL_ID } });

    expect(await screen.findByText("No se pudo cargar el perfil")).toBeInTheDocument();
    expect(screen.queryByText("Cargando perfil…")).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("x");

    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("button", { name: "Guardar perfil" })).toBeInTheDocument();
    expect(tauri.callsTo("profile_get")).toHaveLength(2);
    expect(screen.queryByText("No se pudo cargar el perfil")).not.toBeInTheDocument();
  });

  it("guardar_con_campo_invalido_no_llama_al_backend", async () => {
    const tauri = mount({ overrides: { profile_save: () => [] } });
    await chooseModel();
    await fireEvent.input(screen.getByLabelText("Contexto"), { target: { value: "" } });

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(tauri.callsTo("profile_save")).toHaveLength(0);
    const context = screen.getByLabelText("Contexto");
    expect(context).toHaveAccessibleDescription("Introduce un número entero");
    expect(context).toHaveAttribute("aria-invalid", "true");
  });

  it("guardar_con_decimal_en_campo_entero_no_llama_al_backend", async () => {
    const tauri = mount({ overrides: { profile_save: () => [] } });
    await chooseModel();
    await fireEvent.input(screen.getByLabelText("Top-k"), { target: { value: "1.5" } });

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(tauri.callsTo("profile_save")).toHaveLength(0);
    const topK = screen.getByLabelText("Top-k");
    expect(topK).toHaveAccessibleDescription("Introduce un número entero");
    expect(topK).toHaveAttribute("aria-invalid", "true");
  });

  it("guardar_con_campo_invalido_limpia_el_error_ipc_previo", async () => {
    let attempts = 0;
    mount({
      overrides: {
        profile_save: () => {
          attempts += 1;
          return Promise.reject({ code: "Io", message: "Error de acceso al disco" });
        },
      },
    });
    await chooseModel();
    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Error de acceso al disco");

    await fireEvent.input(screen.getByLabelText("Contexto"), { target: { value: "" } });
    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(attempts).toBe(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("selector_bloqueado_durante_el_guardado", async () => {
    let finishSave: (errors: FieldError[]) => void = () => undefined;
    mount({
      overrides: { profile_save: () => new Promise<FieldError[]>((resolve) => (finishSave = resolve)) },
    });
    await chooseModel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));

    await waitFor(() => expect(screen.getByLabelText("Modelo")).toBeDisabled());
    finishSave([]);
    await waitFor(() => expect(screen.getByLabelText("Modelo")).toBeEnabled());
  });

  it("perfil_obsoleto_no_pisa_al_del_modelo_elegido", async () => {
    const other = readyEntry({ id: "C:\\models\\otro.gguf", display_name: "otro" });
    const resolvers = new Map<string, (view: ProfileView) => void>();
    mount({
      models: [readyEntry(), other],
      overrides: {
        profile_get: (args) => new Promise((resolve) => resolvers.set(args.modelId as string, resolve)),
      },
    });
    await screen.findByRole("option", { name: "otro" });
    await fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: MODEL_ID } });
    await fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: other.id } });
    await waitFor(() => expect(resolvers.size).toBe(2));

    resolvers.get(other.id)?.(profileView({ profile: defaultProfile({ ctx_size: 2222 }) }));
    await waitFor(() => expect(screen.getByLabelText("Contexto")).toHaveValue(2222));
    resolvers.get(MODEL_ID)?.(profileView({ profile: defaultProfile({ ctx_size: 1111 }) }));
    await settle();

    expect(screen.getByLabelText("Contexto")).toHaveValue(2222);
  });
});

describe("Ejecutar: servidor", () => {
  it("solo_modelos_listos_en_el_selector", async () => {
    mount({ models: [readyEntry(), readyEntry({ id: "perdido", display_name: "perdido", status: "Missing" })] });
    await screen.findByRole("option", { name: "mistral-7b-Q4_K_M" });

    const options = within(screen.getByLabelText("Modelo")).getAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual(["Elige un modelo", "mistral-7b-Q4_K_M"]);
  });

  it("iniciar_desactivado_sin_modelo", async () => {
    const tauri = mount();
    await screen.findByRole("option", { name: "mistral-7b-Q4_K_M" });
    await settle();

    expect(startButton()).toBeDisabled();
    expect(tauri.callsTo("server_start")).toHaveLength(0);
  });

  it.each([["NotInstalled"], [{ Broken: { path: "C:\\llama\\llama-server.exe" } }]])(
    "iniciar_desactivado_sin_runtime %j",
    async (runtime) => {
      const tauri = mount({ runtime });
      await chooseModel();
      await settle();

      expect(startButton()).toBeDisabled();
      expect(screen.getByRole("button", { name: "Ir a Ajustes" })).toBeInTheDocument();
      expect(tauri.callsTo("server_start")).toHaveLength(0);
    },
  );

  it("sin_aviso_con_runtime_listo", async () => {
    mount();
    await chooseModel();
    await settle();

    expect(screen.queryByRole("button", { name: "Ir a Ajustes" })).not.toBeInTheDocument();
    expect(startButton()).toBeEnabled();
  });

  it("ir_a_ajustes_navega", async () => {
    const onNavigate = vi.fn();
    mount({ runtime: "NotInstalled" }, onNavigate);

    await fireEvent.click(await screen.findByRole("button", { name: "Ir a Ajustes" }));

    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("settings");
  });

  it("iniciar_llama_al_comando_una_vez", async () => {
    const tauri = mount({ overrides: { server_start: () => new Promise(() => undefined) } });
    await chooseModel();
    await settle();

    void fireEvent.click(startButton());
    void fireEvent.click(startButton());
    await settle();

    expect(tauri.callsTo("server_start").map((call) => call.args)).toEqual([{ modelId: MODEL_ID }]);
    expect(startButton()).toBeDisabled();
  });

  it("iniciar_con_error_muestra_el_mensaje_y_permite_reintentar", async () => {
    mount({
      overrides: { server_start: () => Promise.reject({ code: "NoRuntime", message: "No hay runtime" }) },
    });
    await chooseModel();
    await settle();

    await fireEvent.click(startButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("No hay runtime");
    expect(startButton()).toBeEnabled();
  });

  it("parar_llama_al_comando_una_vez", async () => {
    const tauri = mount({
      state: { Ready: { port: 8080 } },
      overrides: { server_stop: () => new Promise(() => undefined) },
    });
    await waitFor(() => expect(stopButton()).toBeEnabled());

    void fireEvent.click(stopButton());
    void fireEvent.click(stopButton());
    await settle();

    expect(tauri.callsTo("server_stop")).toHaveLength(1);
    expect(stopButton()).toBeDisabled();
  });

  it.each<[string, ServerState, string, string, boolean, boolean]>([
    ["detenido", "Stopped", "Detenido", "neutral", true, false],
    ["cargando", { Starting: { port: 8080 } }, "Cargando", "busy", false, true],
    ["listo", { Ready: { port: 8080 } }, "Listo", "success", false, true],
    ["parando", "Stopping", "Parando", "busy", false, false],
    ["error", { Error: { kind: "Exited", message: "x", suggested_port: null } }, "Error", "error", true, false],
  ])("botones_e_insignia_segun_estado_%s", async (_name, state, label, tone, canStart, canStop) => {
    mount({ state });
    await chooseModel();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(label));

    expect(screen.getByRole("status")).toHaveClass(`run-status-${tone}`);

    expect(startButton().hasAttribute("disabled")).toBe(!canStart);
    expect(stopButton().hasAttribute("disabled")).toBe(!canStop);
  });

  it("iniciar_desactivado_en_marcha", async () => {
    mount({ state: { Starting: { port: 8080 } } });
    await chooseModel();

    await waitFor(() => expect(stopButton()).toBeEnabled());
    expect(startButton()).toBeDisabled();
  });

  it("deja_de_escuchar_al_desmontar", async () => {
    const tauri = mount();
    await screen.findByRole("option", { name: "mistral-7b-Q4_K_M" });
    await settle();
    expect(tauri.activeListeners("server://status")).toBe(1);

    cleanup();

    expect(tauri.activeListeners("server://status")).toBe(0);
    expect(tauri.activeListeners("server://log")).toBe(0);
  });
});

describe("Ejecutar: endpoint y errores", () => {
  it("copiar_endpoint", async () => {
    mount({ state: { Ready: { port: 8080 } } });

    const field = await screen.findByLabelText("Endpoint");
    expect(field).toHaveValue(ENDPOINT);
    expect(field).toHaveAttribute("readonly");
    expect(screen.queryByText("Copiado")).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(ENDPOINT);
    expect(await screen.findByText("Copiado")).toBeInTheDocument();
  });

  it.each<[string, ServerState]>([
    ["cargando", { Starting: { port: 8080 } }],
    ["detenido", "Stopped"],
    ["error", { Error: { kind: "Exited", message: "x", suggested_port: null } }],
  ])("endpoint_oculto_si_no_listo_%s", async (_name, state) => {
    mount({ state });
    await chooseModel();
    await settle();

    expect(screen.queryByLabelText("Endpoint")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar" })).not.toBeInTheDocument();
  });

  it("error_muestra_mensaje_y_log", async () => {
    mount({
      state: { Error: { kind: "Exited", message: "llama-server terminó con el código 1", suggested_port: null } },
      logs: { lines: [line(0, "Stderr")], dropped: 0 },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("llama-server terminó con el código 1");
    expect(await screen.findByText("línea 0")).toBeInTheDocument();
  });

  it.each(["PortBusy", "BinaryNotFound", "SpawnFailed"] as const)(
    "error_de_inicio_no_duplica_el_del_estado_%s",
    async (kind) => {
      const message = "No se pudo iniciar";
      mount({
        state: { Error: { kind, message, suggested_port: null } },
        overrides: { server_start: () => Promise.reject({ code: kind, message }) },
      });
      await chooseModel();
      await settle();

      await fireEvent.click(startButton());
      await settle();

      expect(screen.getAllByRole("alert")).toHaveLength(1);
    },
  );

  it.each(["ModelNotReady", "NoRuntime", "Io"])(
    "error_de_inicio_previo_al_supervisor_se_muestra_con_error_antiguo_%s",
    async (code) => {
      mount({
        state: { Error: { kind: "Exited", message: "llama-server terminó con el código 1", suggested_port: null } },
        overrides: { server_start: () => Promise.reject({ code, message: "Fallo previo al arranque" }) },
      });
      await chooseModel();
      await settle();

      await fireEvent.click(startButton());

      expect(await screen.findByText("Fallo previo al arranque")).toBeInTheDocument();
    },
  );

  it("error_general_visible_con_el_servidor_en_error", async () => {
    mount({
      state: { Error: { kind: "Exited", message: "llama-server terminó con el código 1", suggested_port: null } },
      overrides: { profile_save: () => Promise.reject({ code: "Io", message: "Error de acceso al disco" }) },
    });
    await chooseModel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));

    expect(await screen.findByText("Error de acceso al disco")).toBeInTheDocument();
    expect(screen.getByText("llama-server terminó con el código 1")).toBeInTheDocument();
  });

  it("usar_puerto_sugerido", async () => {
    const tauri = mount({
      state: { Error: { kind: "PortBusy", message: "El puerto 8080 está ocupado", suggested_port: 8081 } },
      overrides: { profile_save: () => [] },
    });
    await chooseModel();

    await fireEvent.click(await screen.findByRole("button", { name: "Usar puerto 8081" }));
    await settle();

    expect(screen.getByLabelText("Puerto")).toHaveValue(8081);
    expect(tauri.callsTo("profile_save").map((call) => call.args)).toEqual([
      { modelId: MODEL_ID, profile: defaultProfile({ port: 8081 }) },
    ]);
    expect(tauri.callsTo("server_start")).toHaveLength(0);
  });

  it("usar_puerto_sugerido_sin_modelo_no_ofrece_el_boton", async () => {
    mount({
      state: { Error: { kind: "PortBusy", message: "El puerto 8080 está ocupado", suggested_port: 8081 } },
    });

    expect(await screen.findByText("El puerto 8080 está ocupado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usar puerto 8081" })).not.toBeInTheDocument();
  });

  it("usar_puerto_sugerido_muestra_error_de_campo_junto_al_puerto", async () => {
    mount({
      state: { Error: { kind: "PortBusy", message: "El puerto 8080 está ocupado", suggested_port: 8081 } },
      overrides: { profile_save: () => [{ field: "port", reason: "puerto no válido" }] },
    });
    await chooseModel();

    await fireEvent.click(await screen.findByRole("button", { name: "Usar puerto 8081" }));
    await settle();

    expect(screen.getByLabelText("Puerto")).toHaveAccessibleDescription("puerto no válido");
  });

  it.each<[string, ServerState]>([
    ["otro_tipo", { Error: { kind: "Exited", message: "x", suggested_port: 8081 } }],
    ["sin_sugerencia", { Error: { kind: "PortBusy", message: "x", suggested_port: null } }],
  ])("sin_boton_de_puerto_%s", async (_name, state) => {
    mount({ state });
    await chooseModel();
    await screen.findByRole("alert");

    expect(screen.queryByRole("button", { name: /Usar puerto/ })).not.toBeInTheDocument();
  });

  it("banda_entre_barra_y_cuerpo", async () => {
    mount({ state: { Error: { kind: "Exited", message: "x", suggested_port: null } } });
    const alert = await screen.findByRole("alert");

    const bar = document.querySelector("header.run-bar");
    const consoleRegion = screen.getByRole("region", { name: "Consola del servidor" });
    const profile = screen.getByRole("complementary", { name: "Perfil" });
    const body = document.querySelector(".run-body");
    expect(bar?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(consoleRegion)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(profile)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(body as Element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe("Ejecutar: disposición", () => {
  it("vista_raiz_run", () => {
    const { container } = render(Run, { onNavigate: () => undefined });
    const root = container.firstElementChild;

    expect(root?.classList.contains("run")).toBe(true);
    const bar = root?.querySelector("header.run-bar") as Element;
    const body = root?.querySelector(".run-body") as Element;
    expect(bar.compareDocumentPosition(body)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("consola_antes_que_el_perfil", async () => {
    mount();
    await chooseModel();

    const body = document.querySelector(".run-body") as Element;
    const consoleRegion = screen.getByRole("region", { name: "Consola del servidor" });
    const profile = screen.getByRole("complementary", { name: "Perfil" });
    expect(consoleRegion.parentElement).toBe(body);
    expect(profile.parentElement).toBe(body);
    expect(consoleRegion.compareDocumentPosition(profile)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("vista_sin_style", async () => {
    const errors: FieldError[] = [{ field: "port", reason: "puerto no válido" }];
    mount({
      state: { Error: { kind: "PortBusy", message: "x", suggested_port: 8081 } },
      logs: { lines: [line(1, "Stderr")], dropped: 0 },
      overrides: { profile_save: () => errors },
    });
    await chooseModel();
    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await settle();

    expect(document.querySelectorAll("[style]")).toHaveLength(0);
  });
});

describe("Ejecutar: consola", () => {
  it("consola_muestra_descartadas", async () => {
    mount({ logs: { lines: [line(500)], dropped: 500 } });

    expect(await screen.findByText("500 líneas descartadas")).toBeInTheDocument();
  });

  it("limpiar_vista_no_llama_al_backend", async () => {
    const tauri = mount({ logs: { lines: [line(3), line(4)], dropped: 5 } });
    await screen.findByText("línea 4");
    await settle();
    const callsBefore = tauri.calls.length;

    await fireEvent.click(screen.getByRole("button", { name: "Limpiar vista" }));

    expect(screen.queryByText("línea 3")).not.toBeInTheDocument();
    expect(screen.queryByText("línea 4")).not.toBeInTheDocument();
    expect(screen.queryByText(/descartadas/)).not.toBeInTheDocument();
    expect(tauri.calls).toHaveLength(callsBefore);
  });

  it("filtrar_la_consola_no_llama_al_backend", async () => {
    const tauri = mount({ logs: { lines: [line(3), line(4, "Stderr")], dropped: 0 } });
    await screen.findByText("línea 4");
    await settle();
    const callsBefore = tauri.calls.length;

    await fireEvent.click(screen.getByRole("button", { name: "Solo stderr" }));
    expect(screen.queryByText("línea 3")).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole("button", { name: "Todo" }));

    expect(screen.getByText("línea 3")).toBeInTheDocument();
    expect(tauri.calls).toHaveLength(callsBefore);
  });

  it("reinicio_vacia_la_consola_con_la_pantalla_abierta", async () => {
    const tauri = mount({
      state: { Error: { kind: "Exited", message: "x", suggested_port: null } },
      logs: { lines: [line(3)], dropped: 5 },
    });
    await screen.findByText("línea 3");
    await settle();

    tauri.emit("server://status", { Starting: { port: 8080 } });
    tauri.emit("server://log", line(4));

    await waitFor(() => expect(screen.queryByText("línea 3")).not.toBeInTheDocument());
    expect(screen.getByText("línea 4")).toBeInTheDocument();
    expect(screen.queryByText(/descartadas/)).not.toBeInTheDocument();
  });
});
