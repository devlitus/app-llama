import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import ModelDetail from "./ModelDetail.svelte";
import type { DownloadRequest, Fit, Gated, MemoryBudget, MemoryEstimate, ModelDetail as Detail, VariantView } from "./types";

afterEach(clearMocks);

const REVISION = "9217a1b2c3d4e5f60718293a4b5c6d7e8f901234";

const ESTIMATE: MemoryEstimate = { bytes: 6_530_612_736, kv_included: true };

const GPU_AND_RAM: MemoryBudget = {
  gpu_bytes: 20_615_843_021,
  ram_bytes: 27_487_790_694,
  unified: false,
  usable_percent: 80,
};

const UNKNOWN_BUDGET: MemoryBudget = { gpu_bytes: null, ram_bytes: null, unified: false, usable_percent: 80 };

interface VariantOptions {
  quant?: string | null;
  fit?: Fit | null;
  recommended?: boolean;
  complete?: boolean;
  partCount?: number;
  estimate?: MemoryEstimate;
}

function variant(name: string, options: VariantOptions = {}): VariantView {
  const { quant = name, fit = "Gpu", recommended = false, complete = true, partCount = 1, estimate = ESTIMATE } = options;
  const parts = Array.from({ length: partCount }, (_, index) => ({
    path: `${name}-${index}.gguf`,
    size: 2_147_483_648,
    sha256: null,
  }));
  return {
    variant: { name, quant, parts, total_bytes: 2_147_483_648 * partCount, complete },
    estimate,
    fit,
    recommended,
  };
}

function detail(variants: VariantView[], overrides: Partial<Detail> = {}, gated: Gated = "Open"): Detail {
  return {
    info: {
      id: "acme/model-GGUF",
      gated,
      downloads: 10,
      likes: 1,
      gguf: { total: null, architecture: "llama", context_length: 32_768, has_chat_template: false, eos_token: null },
      license: "apache-2.0",
      sha: null,
      license_name: null,
      author: null,
      base_model: null,
      pipeline_tag: null,
      datasets: [],
      languages: [],
      tags: [],
      params_total: null,
    },
    ctx: 8192,
    budget: GPU_AND_RAM,
    variants,
    revision: REVISION,
    ...overrides,
  };
}

function respondWith(result: Detail): void {
  mockIPC((command) => (command === "hf_model_sheet" ? new Promise(() => undefined) : result));
}

async function renderDetail(result: Detail): Promise<void> {
  respondWith(result);
  render(ModelDetail, { repoId: "acme/model-GGUF" });
  await screen.findByRole("heading", { level: 2 });
}

function dataRows(): HTMLElement[] {
  return screen.getAllByRole("row").slice(1);
}

describe("ModelDetail", () => {
  it("ficha_renders_variants", async () => {
    await renderDetail(detail([variant("Q4_K_M"), variant("Q5_K_M"), variant("Q8_0")]));

    const rows = dataRows();
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("Q4_K_M")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Q5_K_M")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Q8_0")).toBeInTheDocument();
    expect(within(rows[0]).getByText("2,0 GiB")).toBeInTheDocument();
  });

  it("ficha_shows_loading_then_header", async () => {
    respondWith(detail([variant("Q4_K_M")]));
    render(ModelDetail, { repoId: "acme/model-GGUF" });

    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    await screen.findByRole("table");
    expect(screen.queryByText("Cargando…")).toBeNull();
    expect(screen.getByText("acme")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^model-GGUF$/);
    expect(screen.getByText("Arquitectura llama")).toBeInTheDocument();
    expect(screen.getByText("Contexto 32.768 tokens")).toBeInTheDocument();
    expect(screen.getByText("Licencia apache-2.0")).toBeInTheDocument();
  });

  it("ficha_etiquetas_contadores", async () => {
    await renderDetail(detail([variant("Q4_K_M")]));

    const tags = within(screen.getByRole("list", { name: "Etiquetas" }));
    expect(tags.getByText("10 descargas")).toBeInTheDocument();
  });

  it("ficha_monta_la_ficha_tecnica_del_repo", async () => {
    const requests: unknown[] = [];
    const result = detail([variant("Q4_K_M")]);
    mockIPC((command, args) => {
      if (command !== "hf_model_sheet") return result;
      requests.push(args);
      return new Promise(() => undefined);
    });
    render(ModelDetail, { repoId: "acme/model-GGUF" });

    expect(await screen.findByRole("region", { name: "Ficha técnica" })).toBeInTheDocument();
    expect(screen.getByText("Cargando ficha técnica…")).toBeInTheDocument();
    expect(requests).toEqual([{ repoId: "acme/model-GGUF" }]);
  });

  it("ficha_sin_autor", async () => {
    const info = { ...detail([]).info, id: "gpt2" };
    await renderDetail(detail([variant("Q4_K_M")], { info }));

    expect(document.querySelector(".detail-author")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^gpt2$/);
  });

  it("ficha_tu_equipo", async () => {
    await renderDetail(detail([variant("Q4_K_M")]));

    const machine = within(screen.getByRole("region", { name: "Tu equipo" }));
    expect(
      machine.getByText("Comparado con 19,2 GiB de VRAM y 25,6 GiB de RAM utilizables (80 % del total)"),
    ).toBeInTheDocument();
    expect(machine.getByText(/con contexto de 8192 tokens/)).toBeInTheDocument();
  });

  it("ficha_barra_memoria_vram", async () => {
    await renderDetail(detail([variant("Q4_K_M", { fit: "Gpu" })]));

    const meter = within(dataRows()[0]).getByRole("meter", { name: "32 % de la VRAM utilizable" });
    expect(meter).toHaveAttribute("value", "32");
    expect(meter).toHaveClass("fit-gpu");
  });

  it("ficha_barra_tope", async () => {
    const estimate = { bytes: 52_761_967_679, kv_included: true };
    await renderDetail(detail([variant("Q8_0", { fit: "NoFit", estimate })]));

    const meter = within(dataRows()[0]).getByRole("meter", { name: "Supera la VRAM utilizable" });
    expect(meter).toHaveAttribute("value", "100");
    expect(meter).toHaveClass("fit-nofit");
  });

  it("ficha_sin_barra_si_presupuesto_desconocido", async () => {
    await renderDetail(detail([variant("Q4_K_M", { fit: "Ram" })], { budget: UNKNOWN_BUDGET }));

    expect(within(dataRows()[0]).getByText("Cabe en RAM")).toBeInTheDocument();
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("ficha_sin_barra_si_incompleta", async () => {
    await renderDetail(detail([variant("Q4_0", { complete: false, fit: null })]));

    expect(within(dataRows()[0]).queryByRole("meter")).toBeNull();
  });

  it("ficha_quant_monoespaciada", async () => {
    await renderDetail(detail([variant("Q4_K_M")]));

    expect(within(dataRows()[0]).getByText("Q4_K_M")).toHaveClass("quant");
  });

  it("ficha_boton_primario_en_recomendada", async () => {
    await renderDetail(detail([variant("Q2_K"), variant("Q4_0", { recommended: true })]));

    const card = within(screen.getByRole("region", { name: "Recomendado para tu equipo" }));
    await fireEvent.click(screen.getByRole("button", { name: "Ver otra cuantización" }));
    const other = within(dataRows()[0]).getByRole("button", { name: "Descargar" });
    expect(card.getByRole("button", { name: "Descargar" })).toHaveClass("button-primary");
    expect(other).toHaveClass("button-secondary");
  });

  it("ficha_sin_style", async () => {
    respondWith(detail([variant("Q2_K"), variant("Q4_K_M", { recommended: true }), variant("Q8_0")]));
    const { container } = render(ModelDetail, { repoId: "acme/model-GGUF" });
    await screen.findByRole("heading", { level: 2 });
    await fireEvent.click(screen.getByRole("button", { name: "Ver otras 2 cuantizaciones" }));

    expect(container.querySelector("[style]")).toBeNull();
  });

  it("ficha_boton_singular_con_una_cuantizacion", async () => {
    await renderDetail(detail([variant("Q2_K"), variant("Q4_0", { recommended: true })]));

    expect(screen.getByRole("button", { name: "Ver otra cuantización" })).toBeInTheDocument();
  });

  it("ficha_aria_controls_apunta_a_la_tabla", async () => {
    respondWith(detail([variant("Q2_K"), variant("Q4_0", { recommended: true })]));
    const { container } = render(ModelDetail, { repoId: "acme/model-GGUF" });
    const toggle = await screen.findByRole("button", { name: "Ver otra cuantización" });

    const table = container.querySelector(`[id="${toggle.getAttribute("aria-controls")}"]`);
    expect(table).not.toBeNull();
    expect(table).toHaveAttribute("hidden");
    await fireEvent.click(toggle);
    expect(table).not.toHaveAttribute("hidden");
  });

  it("ficha_unknown_quant_label", async () => {
    await renderDetail(detail([variant("weird", { quant: null })]));

    expect(within(dataRows()[0]).getByText("desconocida")).toBeInTheDocument();
  });

  it("ficha_split_shows_parts", async () => {
    await renderDetail(detail([variant("BF16", { partCount: 2 })]));

    expect(within(dataRows()[0]).getByText("2 partes")).toBeInTheDocument();
  });

  it("ficha_incomplete_variant", async () => {
    await renderDetail(detail([variant("Q4_0", { complete: false })]));

    const row = dataRows()[0];
    expect(within(row).getByText("incompleta")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Descargar" })).toBeNull();
  });

  it("ficha_estimate_orientative", async () => {
    await renderDetail(detail([variant("Q4_K_M", { estimate: ESTIMATE })]));

    expect(within(dataRows()[0]).getByText("≈ 6,1 GiB (orientativa)")).toBeInTheDocument();
    expect(screen.getByText(/con contexto de 8192 tokens/)).toBeInTheDocument();
  });

  it("ficha_estimate_fallback_ctx", async () => {
    const info = { ...detail([]).info, gguf: null };
    const estimate = { bytes: 5_456_870_912, kv_included: false };
    await renderDetail(detail([variant("Q4_K_M", { estimate })], { ctx: 4096, info }));

    expect(within(dataRows()[0]).getByText("≈ 5,1 GiB (sin caché KV)")).toBeInTheDocument();
    expect(screen.getByText(/con contexto de 4096 tokens/)).toBeInTheDocument();
  });

  it("variant_row_descargar_habilitado", async () => {
    await renderDetail(detail([variant("Q4_K_M")]));

    const button = within(dataRows()[0]).getByRole("button", { name: "Descargar" });
    expect(button).toBeEnabled();
  });

  it("variant_row_envia_revision_de_la_ficha", async () => {
    const requests: DownloadRequest[] = [];
    respondWith(detail([variant("BF16", { partCount: 2 })]));
    render(ModelDetail, { repoId: "acme/model-GGUF", onDownload: (request) => requests.push(request) });
    await screen.findByRole("table");

    await fireEvent.click(within(dataRows()[0]).getByRole("button", { name: "Descargar" }));

    expect(requests).toEqual([
      {
        repo_id: "acme/model-GGUF",
        revision: REVISION,
        parts: [
          { path: "BF16-0.gguf", size: 2_147_483_648, sha256: null },
          { path: "BF16-1.gguf", size: 2_147_483_648, sha256: null },
        ],
      },
    ]);
  });

  it("ficha_fit_labels", async () => {
    await renderDetail(
      detail([
        variant("Q2_K", { fit: "Gpu" }),
        variant("Q4_0", { fit: "Gpu" }),
        variant("Q6_K", { fit: "Ram" }),
        variant("Q8_0", { fit: "NoFit" }),
      ]),
    );

    const rows = dataRows();
    expect(within(rows[0]).getByText("Cabe en GPU")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Cabe en GPU")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Cabe en RAM")).toBeInTheDocument();
    expect(within(rows[3]).getByText("No cabe")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Comparado con 19,2 GiB de VRAM y 25,6 GiB de RAM utilizables (80 % del total)",
      ),
    ).toBeInTheDocument();
  });

  it("ficha_recommended_highlight", async () => {
    await renderDetail(
      detail([
        variant("Q2_K", { fit: "Gpu" }),
        variant("model-Q4_0", { quant: "Q4_0", fit: "Gpu", recommended: true }),
        variant("Q6_K", { fit: "Ram" }),
        variant("Q8_0", { fit: "NoFit" }),
      ]),
    );

    const card = within(screen.getByRole("region", { name: "Recomendado para tu equipo" }));
    expect(card.getByText("Q4_0")).toBeInTheDocument();
    expect(screen.queryByText("Recomendada")).toBeNull();
  });

  it("ficha_ninguna_cabe", async () => {
    await renderDetail(detail([variant("Q6_K", { fit: "NoFit" }), variant("Q8_0", { fit: "NoFit" })]));

    expect(screen.getByText("Ninguna cuantización cabe en la memoria de este equipo")).toBeInTheDocument();
  });

  it("ficha_incomplete_no_fit_label", async () => {
    await renderDetail(detail([variant("Q4_0", { complete: false, fit: null })]));

    const row = dataRows()[0];
    expect(within(row).queryByText(/Cabe en/)).toBeNull();
    expect(within(row).queryByText("No cabe")).toBeNull();
  });

  it("ficha_budget_unknown", async () => {
    await renderDetail(
      detail([variant("Q4_K_M", { fit: null }), variant("Q8_0", { fit: null })], { budget: UNKNOWN_BUDGET }),
    );

    expect(screen.getByText("No se pudo detectar la memoria del equipo")).toBeInTheDocument();
    expect(screen.queryByText(/Cabe en/)).toBeNull();
    expect(screen.queryByText("No cabe")).toBeNull();
    expect(screen.queryByText(/Ninguna cuantización cabe/)).toBeNull();
  });

  it("ficha_gated_notice", async () => {
    await renderDetail(detail([variant("Q4_K_M")], {}, "Manual"));

    expect(screen.getByText("Restringido")).toBeInTheDocument();
    expect(screen.getByText(/token de Hugging Face \(en Ajustes\)/)).toBeInTheDocument();
    expect(screen.getByText(/aceptar las condiciones en la web del modelo/)).toBeInTheDocument();
  });

  it("ficha_duplicate_variant_names", async () => {
    const first = variant("x");
    const second = variant("x");
    second.variant.parts = [{ path: "other/x.gguf", size: 2_147_483_648, sha256: null }];

    await renderDetail(detail([first, second]));

    expect(dataRows()).toHaveLength(2);
  });

  it("ficha_error_not_found", async () => {
    mockIPC(() => {
      throw { code: "NotFound", message: "Modelo no encontrado" };
    });
    render(ModelDetail, { repoId: "acme/missing" });

    expect(await screen.findByText("Modelo no encontrado")).toBeInTheDocument();
  });

  describe("cabecera y tarjeta recomendada", () => {
    const FOUR = [
      variant("Q2_K"),
      variant("Q4_0", { recommended: true }),
      variant("Q6_K", { fit: "Ram" }),
      variant("Q8_0", { fit: "NoFit" }),
    ];

    function withInfo(overrides: Partial<Detail["info"]>, variants = FOUR): Detail {
      const base = detail(variants);
      return { ...base, info: { ...base.info, ...overrides } };
    }

    it("cabecera_con_base", async () => {
      await renderDetail(withInfo({ id: "unsloth/Qwen3.8-27B-GGUF", base_model: "Qwen/Qwen3.8-27B" }));

      expect(screen.getByText("Qwen")).toBeInTheDocument();
      expect(screen.getByText("vía unsloth/Qwen3.8-27B-GGUF")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^Qwen3\.8-27B$/);
    });

    it("cabecera_sin_base", async () => {
      await renderDetail(withInfo({ base_model: null }));

      expect(screen.queryByText(/^vía /)).toBeNull();
    });

    it.each([
      ["image-text-to-text", true],
      ["text-generation", false],
    ])("aviso_multimodal %s", async (pipelineTag, shown) => {
      await renderDetail(withInfo({ pipeline_tag: pipelineTag }));

      const notice = screen.queryByText(/se usa solo con texto/);
      expect(notice !== null).toBe(shown);
    });

    it("tarjeta_recomendada", async () => {
      await renderDetail(detail(FOUR));

      const card = within(screen.getByRole("region", { name: "Recomendado para tu equipo" }));
      expect(card.getByText("Q4_0")).toBeInTheDocument();
      expect(card.getByText("Cabe en GPU")).toBeInTheDocument();
      expect(card.getByRole("meter")).toBeInTheDocument();
      expect(card.getByRole("button", { name: "Descargar" })).toBeInTheDocument();
    });

    it("tarjeta_descarga_partes", async () => {
      const requests: DownloadRequest[] = [];
      respondWith(detail([variant("Q2_K"), variant("Q4_0", { recommended: true, partCount: 2 })]));
      render(ModelDetail, { repoId: "acme/model-GGUF", onDownload: (request) => requests.push(request) });
      const card = within(await screen.findByRole("region", { name: "Recomendado para tu equipo" }));

      await fireEvent.click(card.getByRole("button", { name: "Descargar" }));

      expect(requests).toEqual([
        {
          repo_id: "acme/model-GGUF",
          revision: REVISION,
          parts: [
            { path: "Q4_0-0.gguf", size: 2_147_483_648, sha256: null },
            { path: "Q4_0-1.gguf", size: 2_147_483_648, sha256: null },
          ],
        },
      ]);
    });

    it("otras_cuantizaciones_plegadas", async () => {
      await renderDetail(detail(FOUR));

      const toggle = screen.getByRole("button", { name: "Ver otras 3 cuantizaciones" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryAllByRole("row")).toHaveLength(0);
    });

    it("otras_cuantizaciones_desplegadas", async () => {
      await renderDetail(detail(FOUR));

      const toggle = screen.getByRole("button", { name: "Ver otras 3 cuantizaciones" });
      await fireEvent.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(toggle.getAttribute("aria-controls")).toBe(screen.getByRole("table").id);
      expect(dataRows()).toHaveLength(3);
      expect(screen.queryByText("Q4_0", { selector: ".quant" })).toBeInTheDocument();
      expect(dataRows().some((row) => within(row).queryByText("Q4_0") !== null)).toBe(false);
    });

    it("una_sola_variante", async () => {
      await renderDetail(detail([variant("Q4_0", { recommended: true })]));

      expect(screen.queryByRole("button", { name: /Ver otras/ })).toBeNull();
    });

    it("sin_recomendada_tabla_visible", async () => {
      await renderDetail(
        detail([variant("Q2_K", { fit: "NoFit" }), variant("Q4_0", { fit: "NoFit" }), variant("Q6_K", { fit: "NoFit" }), variant("Q8_0", { fit: "NoFit" })]),
      );

      expect(screen.queryByRole("region", { name: "Recomendado para tu equipo" })).toBeNull();
      expect(screen.getByText(/Ninguna cuantización cabe/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Ver otras/ })).toBeNull();
      expect(dataRows()).toHaveLength(4);
    });

    it("sin_presupuesto_tabla_visible", async () => {
      await renderDetail(
        detail([variant("Q2_K", { fit: null }), variant("Q4_0", { fit: null })], { budget: UNKNOWN_BUDGET }),
      );

      expect(screen.queryByRole("region", { name: "Recomendado para tu equipo" })).toBeNull();
      expect(screen.getByText("No se pudo detectar la memoria del equipo")).toBeInTheDocument();
      expect(dataRows()).toHaveLength(2);
    });
  });
});
