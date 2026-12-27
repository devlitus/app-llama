import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProfilePanel from "./ProfilePanel.svelte";
import { defaultProfile, providerSampling, providerView } from "./test-support";

afterEach(cleanup);

function renderPanel(overrides: Record<string, unknown> = {}) {
  const callbacks = {
    onSave: vi.fn(),
    onReset: vi.fn(),
    onRetry: vi.fn(),
    onApplyProvider: vi.fn(),
    onRefreshProvider: vi.fn(),
  };
  render(ProfilePanel, {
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
  return callbacks;
}

const panel = () => screen.getByRole("complementary", { name: "Perfil" });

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

  it.each([
    [false, "Volver a consultar"],
    [true, "Reintentar"],
  ])("nota_vuelve_a_consultar_con_fallo_%s", async (providerFailed, name) => {
    const callbacks = renderPanel({ provider: providerView({ status: "none" }), providerFailed });

    await fireEvent.click(screen.getByRole("button", { name }));

    expect(callbacks.onRefreshProvider).toHaveBeenCalledTimes(1);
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
