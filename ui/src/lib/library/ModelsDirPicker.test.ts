import { clearMocks } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ModelsDirPicker from "./ModelsDirPicker.svelte";
import { mockTauri, type Routes, settle } from "./test-support";
import type { ModelsDirDto } from "./types";

afterEach(() => {
  cleanup();
  clearMocks();
});

const DEFAULT_DIR: ModelsDirDto = { path: "C:\\m", is_default: true };

function routes(overrides: Routes = {}): Routes {
  return { library_models_dir: () => DEFAULT_DIR, ...overrides };
}

describe("Directorio de modelos", () => {
  it("ruta_en_monoespaciada", async () => {
    mockTauri(routes());
    render(ModelsDirPicker, { onChanged: vi.fn() });

    const path = await screen.findByText("C:\\m");
    expect(path.tagName).toBe("CODE");
    expect(path).toHaveClass("models-dir-path");
    expect(screen.getByRole("button", { name: "Cambiar carpeta…" })).toHaveClass("button-secondary");
    expect(screen.getByText("Los modelos que ya tengas no se mueven al cambiar de carpeta.")).toHaveClass(
      "models-dir-note",
    );
  });

  it("error_del_directorio_con_clase", async () => {
    mockTauri(routes({ library_models_dir: () => Promise.reject({ code: "Io", message: "fallo" }) }));
    render(ModelsDirPicker, { onChanged: vi.fn() });

    expect(await screen.findByRole("alert")).toHaveClass("error-text");
  });

  it("muestra_directorio_por_defecto", async () => {
    mockTauri(routes());
    render(ModelsDirPicker, { onChanged: vi.fn() });

    expect(await screen.findByText("C:\\m")).toBeInTheDocument();
    expect(screen.getByText("Carpeta por defecto")).toHaveClass("models-dir-kind");
    expect(screen.queryByText("Carpeta personalizada")).not.toBeInTheDocument();
    expect(screen.getByText("Los modelos que ya tengas no se mueven al cambiar de carpeta.")).toBeInTheDocument();
  });

  it("directorio_elegido_no_dice_por_defecto", async () => {
    mockTauri(routes({ library_models_dir: () => ({ path: "D:\\modelos", is_default: false }) }));
    render(ModelsDirPicker, { onChanged: vi.fn() });

    expect(await screen.findByText("D:\\modelos")).toBeInTheDocument();
    expect(screen.getByText("Carpeta personalizada")).toHaveClass("models-dir-kind");
    expect(screen.queryByText("Carpeta por defecto")).not.toBeInTheDocument();
  });

  it("error_al_leer_el_directorio_se_muestra", async () => {
    mockTauri(
      routes({
        library_models_dir: () => Promise.reject({ code: "Io", message: "Error de acceso al disco" }),
      }),
    );
    render(ModelsDirPicker, { onChanged: vi.fn() });

    expect(await screen.findByRole("alert")).toHaveTextContent("Error de acceso al disco");
  });

  it("cambiar_directorio_cancelado_no_hace_nada", async () => {
    const onChanged = vi.fn();
    const tauri = mockTauri(routes({ "plugin:dialog|open": () => null }));
    render(ModelsDirPicker, { onChanged });

    await fireEvent.click(await screen.findByRole("button", { name: "Cambiar carpeta…" }));
    await settle();
    expect(tauri.callsTo("plugin:dialog|open")).toHaveLength(1);

    expect(tauri.callsTo("library_set_models_dir")).toHaveLength(0);
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByText("C:\\m")).toBeInTheDocument();
  });

  it("cambiar_directorio_guarda_muestra_y_avisa", async () => {
    const onChanged = vi.fn();
    const tauri = mockTauri(
      routes({
        "plugin:dialog|open": () => "D:\\modelos",
        library_set_models_dir: () => ({ path: "D:\\modelos", is_default: false }),
      }),
    );
    render(ModelsDirPicker, { onChanged });

    await fireEvent.click(await screen.findByRole("button", { name: "Cambiar carpeta…" }));

    expect(await screen.findByText("D:\\modelos")).toBeInTheDocument();
    expect(screen.queryByText("Carpeta por defecto")).not.toBeInTheDocument();
    expect(tauri.callsTo("plugin:dialog|open")[0].args).toEqual({
      options: { directory: true, multiple: false },
    });
    expect(tauri.callsTo("library_set_models_dir").map((call) => call.args)).toEqual([
      { path: "D:\\modelos" },
    ]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("cambiar_directorio_sin_aviso", async () => {
    mockTauri(
      routes({
        "plugin:dialog|open": () => "D:\\modelos",
        library_set_models_dir: () => ({ path: "D:\\modelos", is_default: false }),
      }),
    );
    render(ModelsDirPicker);

    await fireEvent.click(await screen.findByRole("button", { name: "Cambiar carpeta…" }));

    expect(await screen.findByText("D:\\modelos")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("directorio_sin_style", async () => {
    mockTauri(routes());
    const { container } = render(ModelsDirPicker);

    await screen.findByText("C:\\m");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("cambiar_directorio_invalido_muestra_error", async () => {
    const onChanged = vi.fn();
    mockTauri(
      routes({
        "plugin:dialog|open": () => "D:\\nada",
        library_set_models_dir: () =>
          Promise.reject({ code: "InvalidModelsDir", message: "La carpeta elegida no existe" }),
      }),
    );
    render(ModelsDirPicker, { onChanged });

    await fireEvent.click(await screen.findByRole("button", { name: "Cambiar carpeta…" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("La carpeta elegida no existe");
    expect(screen.getByText("C:\\m")).toBeInTheDocument();
    expect(screen.queryByText("D:\\nada")).not.toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
