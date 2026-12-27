import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import type { FitHint, Gated, HiddenCounts, SearchItem, SearchPage } from "../lib/hf/types";
import type { HardwareInfo } from "../lib/runtime/types";
import Explore from "./Explore.svelte";

afterEach(clearMocks);

type Call = { cmd: string; args: unknown };

const INITIAL_LIST_TEXT = "Busca modelos GGUF por nombre y pulsa Enter";
const INITIAL_DETAIL_TEXT = "Selecciona un modelo de la lista para ver sus cuantizaciones y si caben en tu equipo";
const REVISION = "9217a1b2c3d4e5f60718293a4b5c6d7e8f901234";
const RTX_4070: HardwareInfo = {
  os: "Windows",
  arch: "X86_64",
  avx2: true,
  avx512: false,
  gpus: [{ name: "RTX 4070", vram_mib: 12_282 }],
  driver_cuda: null,
  vulkan_available: false,
  metal: false,
  ram_bytes: 32 * 1024 ** 3,
};
const PART = { path: "m-Q4.gguf", size: 2_147_483_648, sha256: null };

function item(
  id: string,
  gated: Gated = "Open",
  hint: FitHint | null = null,
  pipelineTag: string | null = null,
): SearchItem {
  return {
    model: {
      id,
      downloads: 12_345,
      likes: 7,
      gated,
      last_modified: "2026-11-12T02:15:52.000Z",
      pipeline_tag: pipelineTag,
      gguf: null,
    },
    hint,
  };
}

function page(
  items: SearchItem[],
  next: string | null = null,
  hidden: HiddenCounts = { no_fit: 0, unknown_size: 0 },
  fitFilter = true,
): SearchPage {
  return { items, next, hidden, fit_filter: fitFilter };
}

function detailFor(id: string) {
  return {
    info: {
      id,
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
    variants: [],
    revision: REVISION,
  };
}

function detailWithVariant(id: string) {
  return {
    ...detailFor(id),
    variants: [
      {
        variant: { name: "Q4", quant: "Q4", parts: [PART], total_bytes: PART.size, complete: true },
        estimate: { bytes: 1, kv_included: true },
        fit: "Gpu",
        recommended: false,
      },
    ],
  };
}

function record(
  handler: (cmd: string, args: unknown) => unknown,
  hardware: () => unknown = () => RTX_4070,
): Call[] {
  const calls: Call[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "hf_model_sheet") return new Promise(() => undefined);
    return cmd === "runtime_hardware" ? hardware() : handler(cmd, args);
  });
  return calls;
}

function callsTo(calls: Call[], cmd: string): Call[] {
  return calls.filter((call) => call.cmd === cmd);
}

function resultRows(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Resultados" })).getAllByRole("listitem");
}

function rowButton(repoId: string): HTMLElement {
  return screen.getByRole("button", { name: new RegExp(`^${repoId},`) });
}

async function search(text: string): Promise<void> {
  await fireEvent.input(screen.getByRole("searchbox"), { target: { value: text } });
  await fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
}

describe("Explore", () => {
  it("explorar_carga_al_abrir", async () => {
    const calls = record(() => page([item("a/1"), item("a/2")]));
    render(Explore);

    await screen.findByRole("list", { name: "Resultados" });
    expect(resultRows()).toHaveLength(2);
    expect(callsTo(calls, "hf_search")).toHaveLength(1);
    expect(callsTo(calls, "hf_search")[0].args).toEqual({ query: "", sort: "downloads" });
    expect(callsTo(calls, "runtime_hardware")).toHaveLength(1);
    expect(screen.queryByText(INITIAL_LIST_TEXT)).toBeNull();
    expect(screen.getByText(INITIAL_DETAIL_TEXT)).toBeInTheDocument();
  });

  it("chip_texto_informativo", () => {
    record(() => page([]));
    render(Explore);

    expect(screen.getByText("Texto (chat)")).toHaveAttribute(
      "title",
      "Modelos de chat de texto, incluidos los multimodales usados solo con texto",
    );
    expect(screen.queryByRole("button", { name: /Texto \(chat\)/ })).toBeNull();
  });

  it("chip_caben_solo_con_filtro", async () => {
    record(() => page([item("a/1")], null, { no_fit: 0, unknown_size: 0 }, true));
    const withFilter = render(Explore);
    await withFilter.findByRole("list", { name: "Resultados" });
    expect(withFilter.getByText("Caben en tu equipo")).toBeInTheDocument();
    withFilter.unmount();

    record(() => page([item("a/1")], null, { no_fit: 0, unknown_size: 0 }, false));
    const withoutFilter = render(Explore);
    await withoutFilter.findByRole("list", { name: "Resultados" });
    expect(withoutFilter.queryByText("Caben en tu equipo")).toBeNull();
  });

  it("aviso_sin_presupuesto", async () => {
    record(() => page([item("a/1")], null, { no_fit: 0, unknown_size: 0 }, false));
    render(Explore);

    expect(
      await screen.findByText(
        "No se pudo detectar la memoria del equipo: se muestran todos los modelos sin filtrar",
      ),
    ).toBeInTheDocument();
  });

  it("sin_aviso_con_filtro", async () => {
    record(() => page([item("a/1")]));
    render(Explore);

    await screen.findByRole("list", { name: "Resultados" });
    expect(screen.queryByText(/se muestran todos los modelos sin filtrar/)).toBeNull();
  });

  it("contador_y_por_que", async () => {
    record(() => page([item("a/1")], null, { no_fit: 2, unknown_size: 1 }));
    render(Explore);

    expect(await screen.findByText("3 ocultos")).toBeInTheDocument();
    const why = screen.getByRole("button", { name: "por qué" });
    expect(why).toHaveAttribute("aria-expanded", "false");
    const explanation = screen.getByText(/1 no publica su tamaño/);
    expect(why.getAttribute("aria-controls")).toBe(explanation.id);
    expect(explanation).not.toBeVisible();
    await fireEvent.click(why);

    expect(why).toHaveAttribute("aria-expanded", "true");
    expect(explanation).toBeVisible();
  });

  it("por_que_se_pliega_en_busqueda_nueva", async () => {
    record(() => page([item("a/1")], null, { no_fit: 2, unknown_size: 1 }));
    render(Explore);

    await fireEvent.click(await screen.findByRole("button", { name: "por qué" }));
    expect(screen.getByRole("button", { name: "por qué" })).toHaveAttribute("aria-expanded", "true");
    await search("llama");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "por qué" })).toHaveAttribute("aria-expanded", "false"),
    );
    expect(screen.getByText(/1 no publica su tamaño/)).not.toBeVisible();
  });

  it("sin_contador_si_cero", async () => {
    record(() => page([item("a/1")]));
    render(Explore);

    await screen.findByRole("list", { name: "Resultados" });
    expect(screen.queryByText(/oculto/)).toBeNull();
    expect(screen.queryByRole("button", { name: "por qué" })).toBeNull();
  });

  it("cero_visibles_con_next", async () => {
    record(() => page([], "https://huggingface.co/next", { no_fit: 3, unknown_size: 0 }));
    render(Explore);

    expect(await screen.findByText("Ninguno de los modelos revisados cabe en tu equipo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cargar más" })).toBeInTheDocument();
  });

  it("cero_visibles_sin_next", async () => {
    record(() => page([], null, { no_fit: 3, unknown_size: 0 }));
    render(Explore);

    expect(await screen.findByText("Ningún resultado cabe en tu equipo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();
  });

  it("explorar_pagina_sin_texto_ofrece_cargar_mas", async () => {
    record(() => page([], "https://huggingface.co/next"));
    render(Explore);

    expect(await screen.findByText("Ningún modelo de texto entre los resultados revisados")).toBeInTheDocument();
    expect(screen.queryByText("Sin resultados")).toBeNull();
    expect(screen.getByRole("button", { name: "Cargar más" })).toBeInTheDocument();
  });

  it("franja_hardware", async () => {
    record(() => page([]));
    render(Explore);

    expect(await screen.findByText("RTX 4070 · 12,0 GiB VRAM · RAM 32,0 GiB")).toBeInTheDocument();
  });

  it("franja_hardware_error", async () => {
    record(
      () => page([item("a/1")]),
      () => {
        throw { code: "Detection", message: "fallo" };
      },
    );
    render(Explore);

    expect(await screen.findByText("No se pudo detectar el hardware")).toBeInTheDocument();
    expect(await screen.findByRole("list", { name: "Resultados" })).toBeInTheDocument();
  });

  it("leyenda_sin_no_cabe", async () => {
    record(() => page([item("a/1")]));
    render(Explore);

    await screen.findByRole("list", { name: "Resultados" });
    const legend = document.querySelector(".fit-legend") as HTMLElement;
    expect(legend).toHaveTextContent("Cabe en GPU");
    expect(legend).toHaveTextContent("Cabe en RAM");
    expect(legend).not.toHaveTextContent("No cabe");
  });

  it("explorar_insignia_multimodal_en_lista", async () => {
    record(() =>
      page([item("a/vl", "Open", null, "image-text-to-text"), item("a/txt", "Open", null, "text-generation")]),
    );
    render(Explore);

    await screen.findByRole("list", { name: "Resultados" });
    expect(screen.getAllByText("Multimodal")).toHaveLength(1);
  });

  it("explorar_renders_results", async () => {
    record(() => page([item("a/open"), item("b/closed", "Manual")]));
    render(Explore);

    await search("llama");

    await screen.findByRole("list", { name: "Resultados" });
    expect(resultRows()).toHaveLength(2);
    expect(screen.getAllByText("Restringido")).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Detalle del modelo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Volver" })).toBeNull();
  });

  it("explorar_renders_fit_badges", async () => {
    const calls = record(() =>
      page([
        item("a/gpu", "Open", { estimate: { bytes: 6_481_006_131, kv_included: true }, fit: "Gpu" }),
        item("b/nofit", "Open", { estimate: { bytes: 52_761_967_679, kv_included: true }, fit: "NoFit" }),
        item("c/none"),
      ]),
    );
    render(Explore);

    await search("llama");

    await screen.findByRole("list", { name: "Resultados" });
    const cards = resultRows();
    const gpu = cards[0].querySelector(".fit-dot.fit-gpu");
    expect(gpu).toHaveAttribute(
      "title",
      "Orientativa: estimada para una cuantización Q4_K_M típica (≈ 6,0 GiB)",
    );
    expect(cards[1].querySelector(".fit-dot")).toBeNull();
    expect(cards[2].querySelector(".fit-dot")).toBeNull();
    expect(callsTo(calls, "hf_search")).toHaveLength(2);
  });

  it("explorar_hint_without_fit_no_badge", async () => {
    record(() =>
      page([item("a/unknown", "Open", { estimate: { bytes: 6_481_006_131, kv_included: true }, fit: null })]),
    );
    render(Explore);

    await search("llama");

    await screen.findByRole("list", { name: "Resultados" });
    const card = resultRows()[0];
    expect(card.querySelector(".fit-dot")).toBeNull();
    expect(within(card).getByRole("button").getAttribute("aria-label")).not.toContain("≈");
  });

  it("explorar_sort_change_replaces_results", async () => {
    const calls = record((_cmd, args) =>
      (args as { sort: string }).sort === "likes" ? page([item("likes/only")]) : page([item("downloads/only")]),
    );
    render(Explore);

    await search("llama");
    await screen.findByRole("button", { name: /^downloads\/only,/ });
    await fireEvent.change(screen.getByLabelText("Ordenar por"), { target: { value: "likes" } });

    expect(await screen.findByRole("button", { name: /^likes\/only,/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^downloads\/only,/ })).toBeNull();
    expect(callsTo(calls, "hf_search")[2].args).toEqual({ query: "llama", sort: "likes" });
  });

  it("explorar_load_more_appends", async () => {
    record((cmd) =>
      cmd === "hf_search"
        ? page([item("a/1"), item("a/2")], "https://huggingface.co/next")
        : page([item("b/1"), item("b/2")]),
    );
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: "Cargar más" }));

    await waitFor(() => expect(resultRows()).toHaveLength(4));
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();
  });

  it("explorar_load_more_no_double_request", async () => {
    const calls = record((cmd) =>
      cmd === "hf_search"
        ? page([item("a/1")], "https://huggingface.co/next")
        : new Promise(() => undefined),
    );
    render(Explore);

    await search("llama");
    const more = await screen.findByRole("button", { name: "Cargar más" });
    await fireEvent.click(more);
    await fireEvent.click(more);

    expect(callsTo(calls, "hf_search_next")).toHaveLength(1);
  });

  it("explorar_empty_state", async () => {
    record(() => page([]));
    render(Explore);

    await search("nada");

    expect(await screen.findByText("Sin resultados")).toBeInTheDocument();
    expect(screen.queryByText(INITIAL_LIST_TEXT)).toBeNull();
  });

  it("explorar_shows_error", async () => {
    record(() => {
      throw { code: "RateLimited", message: "Hugging Face limita las peticiones; reintenta en 30 s" };
    });
    render(Explore);

    await search("llama");

    expect(await screen.findByText(/reintenta en 30 s/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("explorar_retry_repeats_search", async () => {
    let failing = true;
    const calls = record(() => {
      if (failing) throw { code: "Network", message: "Sin conexión con Hugging Face" };
      return page([item("a/ok")]);
    });
    render(Explore);

    await search("llama");
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    failing = false;
    await fireEvent.click(retry);

    expect(await screen.findByRole("button", { name: /^a\/ok,/ })).toBeInTheDocument();
    expect(screen.queryByText("Sin conexión con Hugging Face")).toBeNull();
    const searches = callsTo(calls, "hf_search");
    expect(searches).toHaveLength(3);
    expect(searches[2].args).toEqual(searches[1].args);
  });

  it("explorar_reintento_restaura_el_texto_buscado", async () => {
    let failing = true;
    const calls = record((_cmd, args) => {
      if ((args as { query: string }).query !== "llama") return page([]);
      if (failing) throw { code: "Network", message: "Sin conexión con Hugging Face" };
      return page([item("a/ok")]);
    });
    render(Explore);

    await search("llama");
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    await fireEvent.input(screen.getByRole("searchbox"), { target: { value: "qwen" } });
    failing = false;
    await fireEvent.click(retry);

    expect(await screen.findByRole("button", { name: /^a\/ok,/ })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("llama");
    expect(callsTo(calls, "hf_search").at(-1)?.args).toEqual({ query: "llama", sort: "downloads" });
  });

  it("explorar_reintentar_tras_cargar_mas", async () => {
    let nextFails = true;
    const calls = record((cmd) => {
      if (cmd === "hf_search") return page([item("a/1")], "https://huggingface.co/next");
      if (nextFails) throw { code: "Network", message: "Sin conexión con Hugging Face" };
      return page([item("b/1")]);
    });
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: "Cargar más" }));
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    nextFails = false;
    await fireEvent.click(retry);

    await waitFor(() => expect(resultRows()).toHaveLength(2));
    expect(callsTo(calls, "hf_search")).toHaveLength(2);
    expect(callsTo(calls, "hf_search_next")).toHaveLength(2);
  });

  it("explorar_seleccion_muestra_detalle", async () => {
    const calls = record((cmd) =>
      cmd === "hf_model_detail" ? detailFor("a/open") : page([item("a/open"), item("b/other")]),
    );
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));

    const panel = screen.getByRole("region", { name: "Detalle del modelo" });
    expect(await within(panel).findByRole("heading", { level: 2 })).toHaveTextContent(/^open$/);
    expect(callsTo(calls, "hf_model_detail")[0].args).toEqual({ repoId: "a/open" });
    expect(rowButton("a/open")).toHaveAttribute("aria-current", "true");
    expect(rowButton("b/other")).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("searchbox")).toHaveValue("llama");
    expect(screen.queryByRole("button", { name: "Volver" })).toBeNull();
    expect(callsTo(calls, "hf_search")).toHaveLength(2);
  });

  it("explorar_cambiar_seleccion", async () => {
    const calls = record((cmd, args) =>
      cmd === "hf_model_detail"
        ? detailFor((args as { repoId: string }).repoId)
        : page([item("a/open"), item("b/other")]),
    );
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await screen.findByRole("heading", { level: 2 });
    await fireEvent.click(rowButton("b/other"));

    await waitFor(() => expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^other$/));
    const details = callsTo(calls, "hf_model_detail");
    expect(details).toHaveLength(2);
    expect(details[1].args).toEqual({ repoId: "b/other" });
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(rowButton("b/other")).toHaveAttribute("aria-current", "true");
  });

  it("explorar_ficha_tecnica_se_recarga_al_cambiar_seleccion", async () => {
    const calls = record((cmd, args) =>
      cmd === "hf_model_detail"
        ? detailFor((args as { repoId: string }).repoId)
        : page([item("a/open"), item("b/other")]),
    );
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await screen.findByRole("region", { name: "Ficha técnica" });
    await fireEvent.click(rowButton("b/other"));

    await waitFor(() =>
      expect(callsTo(calls, "hf_model_sheet").map((call) => call.args)).toEqual([
        { repoId: "a/open" },
        { repoId: "b/other" },
      ]),
    );
  });

  it("explorar_respuesta_tardia_ignorada", async () => {
    const resolvers = new Map<string, (value: unknown) => void>();
    record((cmd, args) => {
      if (cmd !== "hf_model_detail") return page([item("a/open"), item("b/other")]);
      const { repoId } = args as { repoId: string };
      return new Promise((resolve) => resolvers.set(repoId, resolve));
    });
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await fireEvent.click(rowButton("b/other"));
    await waitFor(() => expect(resolvers.has("b/other")).toBe(true));
    resolvers.get("b/other")?.(detailFor("b/other"));
    await screen.findByRole("heading", { level: 2 });
    expect(resolvers.has("a/open")).toBe(true);
    resolvers.get("a/open")?.(detailFor("a/open"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const panel = screen.getByRole("region", { name: "Detalle del modelo" });
    expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(/^other$/);
    expect(within(panel).queryByText(/open/)).toBeNull();
  });

  it("explorar_detalle_se_conserva_tras_nueva_busqueda", async () => {
    const calls = record((cmd, args) => {
      if (cmd === "hf_model_detail") return detailFor("a/open");
      return page((args as { query: string }).query === "qwen" ? [item("c/new")] : [item("a/open")]);
    });
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await screen.findByRole("heading", { level: 2 });
    await search("qwen");
    await screen.findByRole("button", { name: /^c\/new,/ });

    const panel = screen.getByRole("region", { name: "Detalle del modelo" });
    expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(/^open$/);
    expect(callsTo(calls, "hf_model_detail")).toHaveLength(1);
    expect(callsTo(calls, "hf_search")).toHaveLength(3);
  });

  it("explorar_detalle_se_conserva_tras_cambiar_orden", async () => {
    const calls = record((cmd, args) => {
      if (cmd === "hf_model_detail") return detailFor("a/open");
      return page((args as { sort: string }).sort === "likes" ? [item("c/new")] : [item("a/open")]);
    });
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await screen.findByRole("heading", { level: 2 });
    await fireEvent.change(screen.getByLabelText("Ordenar por"), { target: { value: "likes" } });
    await screen.findByRole("button", { name: /^c\/new,/ });

    const panel = screen.getByRole("region", { name: "Detalle del modelo" });
    expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(/^open$/);
    expect(callsTo(calls, "hf_model_detail")).toHaveLength(1);
    expect(callsTo(calls, "hf_search")[2].args).toEqual({ query: "llama", sort: "likes" });
  });

  it("explorar_cambiar_seleccion_limpia_error", async () => {
    record((cmd, args) => {
      if (cmd === "hf_model_detail") return detailWithVariant((args as { repoId: string }).repoId);
      if (cmd === "downloads_enqueue_hf") throw { code: "AlreadyQueued", message: "Ya está en la cola" };
      return page([item("a/open"), item("b/other")]);
    });
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await fireEvent.click(await screen.findByRole("button", { name: "Descargar" }));
    await screen.findByRole("alert");
    await fireEvent.click(rowButton("b/other"));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("explorar_leyenda_con_resultados", async () => {
    record(() => page([item("a/1")]));
    render(Explore);

    await search("llama");
    await screen.findByRole("list", { name: "Resultados" });

    const legend = document.querySelector(".fit-legend") as HTMLElement;
    expect(legend.tagName).toBe("P");
    expect(legend).toHaveTextContent("Cabe en GPU");
    expect(legend).toHaveTextContent("Cabe en RAM");
    expect(legend).not.toHaveTextContent("No cabe");
    expect(legend.querySelectorAll(".fit-dot.fit-gpu")).toHaveLength(1);
    expect(legend.querySelectorAll(".fit-dot.fit-ram")).toHaveLength(1);
    expect(legend.querySelectorAll(".fit-dot.fit-nofit")).toHaveLength(0);
  });

  it("explorar_sin_leyenda_sin_resultados", async () => {
    record(() => page([]));
    render(Explore);

    await search("nada");
    await screen.findByText("Sin resultados");

    expect(document.querySelector(".fit-legend")).toBeNull();
  });

  it("explorar_lupa_busca", async () => {
    const calls = record(() => page([item("a/1")]));
    render(Explore);

    await search("llama");

    await screen.findByRole("button", { name: /^a\/1,/ });
    expect(callsTo(calls, "hf_search")[1].args).toEqual({ query: "llama", sort: "downloads" });
  });

  it("explorar_sin_style_en_linea", async () => {
    record((cmd) =>
      cmd === "hf_model_detail"
        ? detailWithVariant("a/open")
        : page([item("a/open")], null, { no_fit: 2, unknown_size: 1 }, false),
    );
    const { container } = render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: "por qué" }));
    await screen.findByText(/No se pudo detectar la memoria/);
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await screen.findByRole("button", { name: "Descargar" });

    expect(container.querySelector("[style]")).toBeNull();
  });

  describe("alta de descarga desde la ficha", () => {
    async function openDetailAndDownload(handler: (cmd: string) => unknown, onNavigate: (id: string) => void) {
      const calls = record((cmd) => (cmd === "hf_model_detail" ? detailWithVariant("a/open") : handler(cmd)));
      render(Explore, { onNavigate });
      await search("llama");
      await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
      await fireEvent.click(await screen.findByRole("button", { name: "Descargar" }));
      return calls;
    }

    it("ficha_descargar_encola_y_navega", async () => {
      const navigated: string[] = [];
      const calls = await openDetailAndDownload(
        (cmd) => (cmd === "downloads_enqueue_hf" ? 7 : page([item("a/open")])),
        (id) => navigated.push(id),
      );

      await waitFor(() => expect(navigated).toEqual(["downloads"]));
      expect(callsTo(calls, "downloads_enqueue_hf")[0].args).toEqual({
        request: { repo_id: "a/open", revision: REVISION, parts: [PART] },
      });
    });

    it("ficha_error_de_alta_se_muestra", async () => {
      const navigated: string[] = [];
      await openDetailAndDownload(
        (cmd) => {
          if (cmd === "downloads_enqueue_hf") {
            throw { code: "AlreadyQueued", message: "Ya está en la cola" };
          }
          return page([item("a/open")]);
        },
        (id) => navigated.push(id),
      );

      const panel = screen.getByRole("region", { name: "Detalle del modelo" });
      expect(await within(panel).findByRole("alert")).toHaveTextContent("Ya está en la cola");
      expect(navigated).toEqual([]);
      expect(screen.getByRole("list", { name: "Resultados" })).toBeInTheDocument();
    });

    it("explorar_error_de_alta_tardio_no_cruza_de_modelo", async () => {
      const navigated: string[] = [];
      let rejectEnqueue: (reason: unknown) => void = () => undefined;
      record((cmd, args) => {
        if (cmd === "hf_model_detail") return detailWithVariant((args as { repoId: string }).repoId);
        if (cmd === "downloads_enqueue_hf") {
          return new Promise((_resolve, reject) => {
            rejectEnqueue = reject;
          });
        }
        return page([item("a/open"), item("b/other")]);
      });
      render(Explore, { onNavigate: (id: string) => navigated.push(id) });

      await search("llama");
      await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
      await fireEvent.click(await screen.findByRole("button", { name: "Descargar" }));
      await fireEvent.click(rowButton("b/other"));
      const panel = screen.getByRole("region", { name: "Detalle del modelo" });
      await waitFor(() => expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(/^other$/));
      rejectEnqueue({ code: "AlreadyQueued", message: "Ya está en la cola" });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(within(panel).queryByRole("alert")).toBeNull();
      expect(navigated).toEqual([]);
    });
  });

  it("explorar_enter_triggers_search", async () => {
    const calls = record(() => page([item("a/1")]));
    render(Explore);

    const box = screen.getByRole("searchbox");
    await fireEvent.input(box, { target: { value: "qwen" } });
    await fireEvent.keyDown(box, { key: "Enter" });

    await screen.findByRole("button", { name: /^a\/1,/ });
    expect(callsTo(calls, "hf_search")).toHaveLength(2);
    expect(callsTo(calls, "hf_search")[1].args).toEqual({ query: "qwen", sort: "downloads" });
  });
});
