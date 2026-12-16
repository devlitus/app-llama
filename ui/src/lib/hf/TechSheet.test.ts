import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import TechSheet from "./TechSheet.svelte";
import type { TechSheet as Sheet } from "./types";

afterEach(clearMocks);

const REPO = "unsloth/Qwen3.8-27B-GGUF";
const BASE = "Qwen/Qwen3.8-27B";

function sheet(overrides: Partial<Sheet> = {}): Sheet {
  return {
    base_repo: BASE,
    quantizer: "unsloth",
    training: {
      status: "ok",
      source: "base",
      summary: "Modelo de lenguaje de uso general.",
      sections: [
        { kind: "description", text: "Descripción del modelo." },
        { kind: "limitations", text: "Puede alucinar." },
      ],
      task: "text-generation",
      params_total: 27_000_000_000,
      languages: ["en", "es"],
      datasets: ["ds-1"],
      architecture: {
        architectures: ["Qwen3ForCausalLM"],
        model_type: "qwen3",
        num_hidden_layers: 64,
        hidden_size: 5120,
        num_attention_heads: 40,
        num_key_value_heads: 8,
        num_experts: null,
        max_position_embeddings: 262_144,
        vocab_size: 151_936,
      },
      architecture_status: "ok",
      architecture_source: "base",
      gguf_architecture: "qwen35",
      context_length: 262_144,
      context_source: "gguf_metadata",
    },
    settings: {
      status: "ok",
      source: "base",
      values: {
        temperature: 1,
        top_p: 0.95,
        top_k: 20,
        min_p: null,
        repetition_penalty: null,
        max_new_tokens: null,
        do_sample: null,
      },
    },
    provider: {
      status: "ok",
      source: "base",
      provider: "Qwen",
      license: "apache-2.0",
      license_name: null,
      eos_token: "<|im_end|>",
      gated: "Open",
      tags: ["chat"],
      chat_template_included: true,
    },
    ...overrides,
  };
}

function mockSheet(value: Sheet, calls: Array<[string, unknown]> = []) {
  mockIPC((command, args) => {
    calls.push([command, args]);
    if (command === "hf_model_sheet") return value;
    return undefined;
  });
}

async function renderLoaded(value: Sheet = sheet(), calls: Array<[string, unknown]> = []) {
  mockSheet(value, calls);
  const view = render(TechSheet, { repoId: REPO });
  await screen.findByRole("tablist");
  return view;
}

describe("TechSheet", () => {
  it("ficha_cargando_y_lista", async () => {
    let resolve: (value: Sheet) => void = () => undefined;
    const pending = new Promise<Sheet>((done) => (resolve = done));
    mockIPC(() => pending);
    render(TechSheet, { repoId: REPO });
    expect(screen.getByText("Cargando ficha técnica…")).toBeTruthy();
    resolve(sheet());
    expect(await screen.findByRole("tablist")).toBeTruthy();
    expect(screen.queryByText("Cargando ficha técnica…")).toBeNull();
  });

  it("ficha_error_reintenta", async () => {
    let calls = 0;
    mockIPC(() => {
      calls += 1;
      if (calls === 1) throw new Error("sin red");
      return sheet();
    });
    render(TechSheet, { repoId: REPO });
    await fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("tablist")).toBeTruthy();
    expect(calls).toBe(2);
  });

  it("entrenamiento_resumen_y_secciones", async () => {
    await renderLoaded();
    expect(screen.getByText("Modelo de lenguaje de uso general.")).toBeTruthy();
    expect(screen.getByText("Descripción")).toBeTruthy();
    expect(screen.getByText("Limitaciones")).toBeTruthy();
    expect(screen.getByText("Texto de la ficha del proveedor, en su idioma original")).toBeTruthy();
    expect(screen.getByText("Generación de texto")).toBeTruthy();
    expect(screen.getByText("27B")).toBeTruthy();
    expect(screen.getByText("262.144 tokens")).toBeTruthy();
  });

  it("entrenamiento_sin_readme", async () => {
    const value = sheet();
    value.training = { ...value.training, status: "missing", summary: null, sections: [] };
    await renderLoaded(value);
    expect(screen.getByText("El proveedor no publica una descripción en su ficha")).toBeTruthy();
  });

  it("entrenamiento_datasets_recortados", async () => {
    const value = sheet();
    value.training = {
      ...value.training,
      datasets: Array.from({ length: 13 }, (_, index) => `dataset-${index}`),
    };
    await renderLoaded(value);
    expect(screen.getAllByText(/^dataset-\d+$/)).toHaveLength(10);
    expect(screen.getByText("y 3 más")).toBeTruthy();
  });

  it("entrenamiento_datasets_repetidos", async () => {
    const value = sheet();
    value.training = { ...value.training, datasets: ["ds-1", "ds-1"] };
    await renderLoaded(value);
    expect(screen.getAllByText("ds-1")).toHaveLength(2);
  });

  it("entrenamiento_etiquetas_repetidas", async () => {
    const value = sheet();
    value.provider = { ...value.provider, tags: ["chat", "chat"] };
    await renderLoaded(value);
    expect(screen.getAllByText("chat")).toHaveLength(2);
  });

  it("ajustes_valores_y_fuente", async () => {
    await renderLoaded();
    await fireEvent.click(screen.getByRole("tab", { name: "Ajustes recomendados" }));
    expect(screen.getByRole("row", { name: /Temperatura.*1$/ })).toBeTruthy();
    expect(screen.getByText("0,95")).toBeTruthy();
    expect(screen.getByText("20")).toBeTruthy();
    expect(screen.getByText(`Fuente: generation_config.json de ${BASE}`)).toBeTruthy();
    expect(screen.getByText("Contexto máximo: 262.144 tokens (metadatos del GGUF)")).toBeTruthy();
    for (const label of [/Min P/, /Penalización por repetición/, /Máximo de tokens generados/]) {
      expect(screen.getByRole("row", { name: new RegExp(`${label.source}.*Sin dato del proveedor`) })).toBeTruthy();
    }
  });

  it("ajustes_restringidos", async () => {
    const value = sheet();
    value.settings = { status: "restricted", source: "base", values: null };
    await renderLoaded(value);
    await fireEvent.click(screen.getByRole("tab", { name: "Ajustes recomendados" }));
    expect(screen.getByText(/restringido.*Ajustes|Ajustes.*restringido/i, { selector: "p" })).toBeTruthy();
  });

  it("ajustes_sin_boton_aplicar", async () => {
    const { container } = await renderLoaded();
    expect(container.textContent).not.toContain("Aplicar estos ajustes al ejecutar");
  });

  it("proveedor_datos", async () => {
    await renderLoaded();
    expect(screen.getByText("Qwen")).toBeTruthy();
    expect(screen.getByText("unsloth")).toBeTruthy();
    expect(screen.getByText("apache-2.0")).toBeTruthy();
    expect(screen.getByText("Incluida en el GGUF")).toBeTruthy();
    expect(screen.getByText("Token de fin")).toBeTruthy();
    expect(screen.getByText("<|im_end|>")).toBeTruthy();
  });

  it("proveedor_licencia_con_nombre", async () => {
    const value = sheet();
    value.provider = { ...value.provider, license: "other", license_name: "qwen-research" };
    await renderLoaded(value);
    expect(screen.getByText("other (qwen-research)")).toBeTruthy();
  });

  it("proveedor_sin_token_de_fin", async () => {
    const value = sheet();
    value.provider = { ...value.provider, eos_token: null };
    await renderLoaded(value);
    expect(screen.queryByText("Token de fin")).toBeNull();
  });

  it("proveedor_sin_plantilla", async () => {
    const value = sheet();
    value.provider = { ...value.provider, chat_template_included: false };
    await renderLoaded(value);
    expect(screen.getByText("No incluida: se usará chatml al ejecutar")).toBeTruthy();
  });

  it("proveedor_abre_pagina", async () => {
    const calls: Array<[string, unknown]> = [];
    await renderLoaded(sheet(), calls);
    await fireEvent.click(screen.getByRole("tab", { name: "Proveedor" }));
    await fireEvent.click(screen.getByRole("button", { name: "Abrir en Hugging Face" }));
    await waitFor(() => expect(calls).toContainEqual(["hf_open_model_page", { repoId: REPO }]));
  });

  it("proveedor_abre_modelo_base", async () => {
    const calls: Array<[string, unknown]> = [];
    await renderLoaded(sheet(), calls);
    await fireEvent.click(screen.getByRole("tab", { name: "Proveedor" }));
    await fireEvent.click(screen.getByRole("button", { name: "Ficha del modelo base" }));
    await waitFor(() => expect(calls).toContainEqual(["hf_open_model_page", { repoId: BASE }]));
  });

  it("proveedor_sin_base_sin_boton_base", async () => {
    const { container } = await renderLoaded(sheet({ base_repo: null }));
    expect(container.textContent).not.toContain("Ficha del modelo base");
  });

  it("readme_como_texto", async () => {
    const value = sheet();
    value.training = { ...value.training, summary: "<script>x</script><a href='y'>z</a>" };
    const { container } = await renderLoaded(value);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(screen.getByText("<script>x</script><a href='y'>z</a>")).toBeTruthy();
  });

  it("ficha_carga_una_sola_vez", async () => {
    const calls: Array<[string, unknown]> = [];
    await renderLoaded(sheet(), calls);
    expect(calls.filter(([command]) => command === "hf_model_sheet")).toHaveLength(1);
  });

  it("ficha_sin_style", async () => {
    const { container } = await renderLoaded();
    expect(container.querySelector("[style]")).toBeNull();
  });
});
