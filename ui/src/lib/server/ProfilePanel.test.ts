import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockTauri, type Routes, settle, type TauriMock } from "../library/test-support";
import ProfilePanel from "./ProfilePanel.svelte";
import { defaultProfile, providerSampling, providerView } from "./test-support";

afterEach(() => {
  cleanup();
  clearMocks();
});

const NO_TOKEN = { present: false, user: null, invalid: false };

function mockPanel(routes: Routes = {}): TauriMock {
  return mockTauri({ hf_token_status: () => NO_TOKEN, ...routes });
}

function renderPanel(overrides: Record<string, unknown> = {}) {
  const callbacks = {
    onSave: vi.fn(),
    onReset: vi.fn(),
    onRetry: vi.fn(),
    onApplyProvider: vi.fn(),
    onRefreshProvider: vi.fn(),
  };
  const { rerender } = render(ProfilePanel, {
    draft: defaultProfile(),
    modelSelected: true,
    errors: [],
    busy: false,
    restartNotice: false,
    loadFailed: false,
    provider: providerView(),
    providerFailed: false,
    ...callbacks,
    ...overrides,
  });
  return { ...callbacks, rerender };
}

const panel = () => screen.getByRole("complementary", { name: "Perfil" });
const openButton = () => screen.queryByRole("button", { name: "Abrir en Hugging Face" });
const restricted = () => providerView({ status: "restricted", repo: "o/r" });

const NO_ACCESS = "Sin acceso al repositorio del proveedor: se usan los valores de la app";
const TOKEN_WITHOUT_ACCESS =
  "El token guardado no da acceso: puede que tengas que aceptar las condiciones en la página del modelo o en la de su modelo base";

describe("ProfilePanel", () => {
  it("panel_sin_modelo", () => {
    renderPanel({ modelSelected: false, draft: null });

    const empty = within(panel()).getByText("Elige un modelo para editar su perfil");
    expect(empty).toHaveClass("empty-state");
    expect(screen.queryByRole("button", { name: "Restablecer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar perfil" })).not.toBeInTheDocument();
  });

  it("panel_cargando", () => {
    renderPanel({ modelSelected: true, draft: null, loadFailed: false });

    expect(within(panel()).getByText("Cargando perfil…")).toHaveClass("empty-state");
    expect(screen.queryByRole("button", { name: "Restablecer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("panel_fallo_de_carga", async () => {
    const callbacks = renderPanel({ modelSelected: true, draft: null, loadFailed: true });

    expect(within(panel()).getByText("No se pudo cargar el perfil")).toHaveClass("empty-state");
    expect(screen.queryByText("Cargando perfil…")).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(callbacks.onRetry).toHaveBeenCalledTimes(1);
  });

  it("panel_numero_extra_con_clase", () => {
    renderPanel({ draft: defaultProfile({ n_gpu_layers: { Exact: 10 }, threads: 4 }) });

    expect(screen.getByLabelText("Número de capas")).toHaveClass("profile-number");
    expect(screen.getByLabelText("Número de hilos")).toHaveClass("profile-number");
  });

  it("panel_con_perfil", () => {
    renderPanel();

    const labels = Array.from(panel().querySelectorAll(".profile-row label"), (label) => label.textContent);
    expect(labels).toEqual([
      "Contexto",
      "Capas en GPU",
      "Hilos",
      "Lote",
      "Puerto",
      "Flash attention",
      "Plantilla",
      "Temperatura",
      "Top-p",
      "Top-k",
      "Min-p",
      "Penalización por repetición",
    ]);
    const reset = screen.getByRole("button", { name: "Restablecer" });
    const title = screen.getByRole("heading", { name: "Perfil" });
    expect(reset.closest(".run-profile-header")).not.toBeNull();
    expect(reset.closest(".run-profile-header")).toBe(title.closest(".run-profile-header"));
    const save = screen.getByRole("button", { name: "Guardar perfil" });
    expect(save).toHaveAttribute("type", "submit");
    const buttons = within(panel()).getAllByRole("button");
    expect(buttons[buttons.length - 1]).toBe(save);
  });

  it("panel_restablecer", async () => {
    const callbacks = renderPanel();

    await fireEvent.click(screen.getByRole("button", { name: "Restablecer" }));

    expect(callbacks.onReset).toHaveBeenCalledTimes(1);
    expect(callbacks.onSave).not.toHaveBeenCalled();
  });

  it("panel_guardar", async () => {
    const callbacks = renderPanel();

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));

    expect(callbacks.onSave).toHaveBeenCalledTimes(1);
  });

  it("panel_ocupado", () => {
    renderPanel({ busy: true });

    expect(screen.getByRole("button", { name: "Restablecer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar perfil" })).toBeDisabled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("panel_aviso_de_reinicio_%s", (restartNotice, count) => {
    renderPanel({ restartNotice });

    expect(screen.queryAllByText("Los cambios se aplicarán al reiniciar el servidor")).toHaveLength(count);
  });

  it("panel_error_de_campo", () => {
    renderPanel({ errors: [{ field: "port", reason: "puerto no válido" }] });

    const port = screen.getByLabelText("Puerto");
    expect(port).toHaveAccessibleDescription("puerto no válido");
    expect(port).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Lote")).not.toHaveAccessibleDescription();
  });

  it.each([
    ["numero_de_capas", "n_gpu_layers", { n_gpu_layers: { Exact: 3 } }, "Número de capas"],
    ["numero_de_hilos", "threads", { threads: 2 }, "Número de hilos"],
  ])("panel_error_en_%s", (_slug, field, values, label) => {
    renderPanel({
      draft: defaultProfile(values),
      errors: [{ field, reason: "fuera de rango" }],
    });

    const input = screen.getByLabelText(label);
    expect(input).toHaveAccessibleDescription("fuera de rango");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("formulario_muestra_campos_nuevos", () => {
    renderPanel({ draft: defaultProfile({ top_k: 20, min_p: 0.05, repeat_penalty: 1.1 }) });

    expect(screen.getByLabelText("Top-k")).toHaveValue(20);
    expect(screen.getByLabelText("Min-p")).toHaveValue(0.05);
    expect(screen.getByLabelText("Penalización por repetición")).toHaveValue(1.1);
  });

  it("formulario_muestra_error_de_top_k", () => {
    renderPanel({ errors: [{ field: "top_k", reason: "x" }] });

    const topK = screen.getByLabelText("Top-k");
    expect(topK).toHaveAttribute("aria-invalid", "true");
    expect(topK).toHaveAccessibleDescription("x");
  });

  it("editar_top_k_actualiza_borrador", async () => {
    const draft = defaultProfile();
    renderPanel({ draft });

    await fireEvent.input(screen.getByLabelText("Top-k"), { target: { value: "30" } });

    expect(draft.top_k).toBe(30);
  });

  it.each([
    ["temperature", 0.33],
    ["top_p", 0.92],
    ["min_p", 0.015],
    ["repeat_penalty", 1.02],
  ])("guardar_acepta_%s_fuera_del_step", async (field, value) => {
    const callbacks = renderPanel({ draft: defaultProfile({ [field]: value }) });

    await fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));

    expect(callbacks.onSave).toHaveBeenCalledTimes(1);
  });

  it("nota_del_proveedor_se_anuncia_bajo_el_formulario", () => {
    renderPanel();

    const note = screen.getByText("Modelo sin proveedor conocido: se usan los valores de la app");
    expect(note.closest("[aria-live='polite']")).not.toBeNull();
    const save = screen.getByRole("button", { name: "Guardar perfil" });
    expect(save.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("nota_aplica_los_valores_del_proveedor", async () => {
    const values = providerSampling({ temperature: 0.6 });
    const callbacks = renderPanel({ provider: providerView({ status: "gguf", values }) });

    await fireEvent.click(screen.getByRole("button", { name: "Usar valores del proveedor" }));

    expect(callbacks.onApplyProvider).toHaveBeenCalledTimes(1);
  });

  it("nota_reintenta_tras_un_fallo", async () => {
    const callbacks = renderPanel({ provider: providerView({ status: "none" }), providerFailed: true });

    await fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(callbacks.onRefreshProvider).toHaveBeenCalledTimes(1);
    expect(openButton()).not.toBeInTheDocument();
  });

  it("nota_sin_ajustes_abre_el_modelo", async () => {
    const tauri = mockPanel();
    const callbacks = renderPanel({ provider: providerView({ status: "none", repo: "o/r" }) });

    await fireEvent.click(screen.getByRole("button", { name: "Abrir en Hugging Face" }));
    await settle();

    expect(tauri.callsTo("hf_open_model_page").map((call) => call.args)).toEqual([{ repoId: "o/r" }]);
    expect(tauri.callsTo("hf_token_status")).toHaveLength(0);
    expect(callbacks.onRefreshProvider).not.toHaveBeenCalled();
  });

  it("nota_sin_repo_no_ofrece_enlace", () => {
    renderPanel({ provider: providerView({ status: "none", repo: null }) });

    expect(openButton()).not.toBeInTheDocument();
  });

  it("nota_restringida_consulta_el_token_una_vez", async () => {
    const tauri = mockPanel();
    const { rerender } = renderPanel({ provider: restricted() });
    await settle();

    await rerender({ provider: restricted() });
    await settle();

    expect(tauri.callsTo("hf_token_status")).toHaveLength(1);
  });

  it("nota_restringida_con_token_no_pide_otro", async () => {
    mockPanel({ hf_token_status: () => ({ present: true, user: "ana", invalid: false }) });
    renderPanel({ provider: restricted() });

    expect(await screen.findByText(`${NO_ACCESS}. ${TOKEN_WITHOUT_ACCESS}`)).toBeInTheDocument();
    expect(screen.queryByText(/Falta el token/)).not.toBeInTheDocument();
  });

  it("nota_restringida_con_token_en_curso", async () => {
    mockPanel({ hf_token_status: () => new Promise(() => undefined) });
    renderPanel({ provider: restricted() });
    await settle();

    expect(screen.getByText(NO_ACCESS)).toBeInTheDocument();
    expect(openButton()).toBeInTheDocument();
  });

  it("nota_restringida_con_fallo_del_llavero", async () => {
    mockPanel({ hf_token_status: () => Promise.reject({ code: "Secret", message: "x" }) });
    renderPanel({ provider: restricted() });
    await settle();

    expect(screen.getByText(NO_ACCESS)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("nota_ignora_el_token_de_un_estado_anterior", async () => {
    let answerFirst: (status: typeof NO_TOKEN) => void = () => undefined;
    const first = new Promise<typeof NO_TOKEN>((resolve) => {
      answerFirst = resolve;
    });
    const second = new Promise(() => undefined);
    const answers = [first, second];
    mockPanel({ hf_token_status: () => answers.shift() });
    const { rerender } = renderPanel({ provider: restricted() });
    await rerender({ provider: providerView({ status: "none" }) });
    await rerender({ provider: restricted() });

    answerFirst(NO_TOKEN);
    await settle();

    expect(screen.getByText(NO_ACCESS)).toBeInTheDocument();
  });

  it("nota_olvida_el_token_al_cambiar_de_estado", async () => {
    const answers = [Promise.resolve(NO_TOKEN), new Promise(() => undefined)];
    mockPanel({ hf_token_status: () => answers.shift() });
    const { rerender } = renderPanel({ provider: restricted() });
    expect(await screen.findByText(/Falta el token/)).toBeInTheDocument();

    await rerender({ provider: providerView({ status: "none" }) });
    await rerender({ provider: restricted() });
    await settle();

    expect(screen.getByText(NO_ACCESS)).toBeInTheDocument();
  });

  it("nota_fallo_al_abrir_el_navegador", async () => {
    const failure = { code: "OpenFailed", message: "No se pudo abrir el navegador" };
    let attempts = 0;
    mockPanel({
      hf_open_model_page: () => {
        attempts += 1;
        return attempts === 1 ? Promise.reject(failure) : undefined;
      },
    });
    renderPanel({ provider: providerView({ status: "none", repo: "o/r" }) });

    await fireEvent.click(screen.getByRole("button", { name: "Abrir en Hugging Face" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(failure.message);
    expect(alert.closest("[aria-live]")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Abrir en Hugging Face" }));
    await settle();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("panel_sin_style", () => {
    const { container } = render(ProfilePanel, {
      draft: defaultProfile(),
      modelSelected: true,
      errors: [{ field: "port", reason: "puerto no válido" }],
      busy: false,
      restartNotice: true,
      loadFailed: false,
      provider: providerView({ status: "none" }),
      providerFailed: false,
      onSave: vi.fn(),
      onReset: vi.fn(),
      onRetry: vi.fn(),
      onApplyProvider: vi.fn(),
      onRefreshProvider: vi.fn(),
    });

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
