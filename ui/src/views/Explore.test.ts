import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import type { FitHint, Gated, SearchItem, SearchPage } from "../lib/hf/types";
import Explore from "./Explore.svelte";

afterEach(clearMocks);

type Call = { cmd: string; args: unknown };

const INITIAL_LIST_TEXT = "Busca modelos GGUF por nombre y pulsa Enter";
const INITIAL_DETAIL_TEXT = "Selecciona un modelo de la lista para ver sus cuantizaciones y si caben en tu equipo";
const REVISION = "9217a1b2c3d4e5f60718293a4b5c6d7e8f901234";
const PART = { path: "m-Q4.gguf", size: 2_147_483_648, sha256: null };

function item(id: string, gated: Gated = "Open", hint: FitHint | null = null): SearchItem {
  return {
    model: {
      id,
      downloads: 12_345,
      likes: 7,
      gated,
      last_modified: "2026-11-12T02:15:52.000Z",
      pipeline_tag: null,
      gguf: null,
    },
    hint,
  };
}

function page(items: SearchItem[], next: string | null = null): SearchPage {
  return { items, next, hidden: { no_fit: 0, unknown_size: 0 }, fit_filter: true };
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

function record(handler: (cmd: string, args: unknown) => unknown): Call[] {
  const calls: Call[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    return handler(cmd, args);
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
  it("explorar_estado_inicial", () => {
    const calls = record(() => page([]));
    render(Explore);

    expect(screen.getByText(INITIAL_LIST_TEXT)).toBeInTheDocument();
    expect(screen.getByText(INITIAL_DETAIL_TEXT)).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(calls).toHaveLength(0);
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
    expect(cards[1].querySelector(".fit-dot.fit-nofit")).not.toBeNull();
    expect(cards[2].querySelector(".fit-dot")).toBeNull();
    expect(callsTo(calls, "hf_search")).toHaveLength(1);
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
    expect(callsTo(calls, "hf_search")[1].args).toEqual({ query: "llama", sort: "likes" });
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
    expect(searches).toHaveLength(2);
    expect(searches[1].args).toEqual(searches[0].args);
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
    expect(callsTo(calls, "hf_search")).toHaveLength(1);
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
    expect(callsTo(calls, "hf_search")).toHaveLength(1);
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
    let searches = 0;
    const calls = record((cmd) => {
      if (cmd === "hf_model_detail") return detailFor("a/open");
      searches += 1;
      return page(searches === 1 ? [item("a/open")] : [item("c/new")]);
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
    expect(callsTo(calls, "hf_search")).toHaveLength(2);
  });

  it("explorar_detalle_se_conserva_tras_cambiar_orden", async () => {
    const calls = record((cmd) => (cmd === "hf_model_detail" ? detailFor("a/open") : page([item("a/open")])));
    render(Explore);

    await search("llama");
    await fireEvent.click(await screen.findByRole("button", { name: /^a\/open,/ }));
    await screen.findByRole("heading", { level: 2 });
    await fireEvent.change(screen.getByLabelText("Ordenar por"), { target: { value: "likes" } });
    await waitFor(() => expect(callsTo(calls, "hf_search")).toHaveLength(2));

    const panel = screen.getByRole("region", { name: "Detalle del modelo" });
    expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(/^open$/);
    expect(callsTo(calls, "hf_model_detail")).toHaveLength(1);
    expect(callsTo(calls, "hf_search")[1].args).toEqual({ query: "llama", sort: "likes" });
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
    expect(legend).toHaveTextContent("No cabe");
    expect(legend.querySelectorAll(".fit-dot.fit-gpu")).toHaveLength(1);
    expect(legend.querySelectorAll(".fit-dot.fit-ram")).toHaveLength(1);
    expect(legend.querySelectorAll(".fit-dot.fit-nofit")).toHaveLength(1);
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
    expect(callsTo(calls, "hf_search")[0].args).toEqual({ query: "llama", sort: "downloads" });
  });

  it("explorar_sin_style_en_linea", async () => {
    record((cmd) => (cmd === "hf_model_detail" ? detailWithVariant("a/open") : page([item("a/open")])));
    const { container } = render(Explore);

    await search("llama");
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
    expect(callsTo(calls, "hf_search")).toHaveLength(1);
    expect(callsTo(calls, "hf_search")[0].args).toEqual({ query: "qwen", sort: "downloads" });
  });
});
