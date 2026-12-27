import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { ExploreState } from "./explore-state.svelte";
import type { SearchItem, SearchPage } from "./types";

afterEach(clearMocks);

function item(id: string): SearchItem {
  return {
    model: {
      id,
      downloads: 10,
      likes: 1,
      gated: "Open",
      last_modified: null,
      pipeline_tag: null,
      gguf: null,
    },
    hint: null,
  };
}

function page(ids: string[], next: string | null = null): SearchPage {
  return { items: ids.map(item), next, hidden: { no_fit: 0, unknown_size: 0 }, fit_filter: true };
}

describe("ExploreState", () => {
  it("explore_state_search_replaces_items", async () => {
    mockIPC(() => page(["new/model"]));
    const state = new ExploreState();
    state.items = [item("old/model")];

    await state.search();

    expect(state.items.map((i) => i.model.id)).toEqual(["new/model"]);
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
  });

  it("explore_state_load_more_appends", async () => {
    mockIPC((cmd) =>
      cmd === "hf_search" ? page(["a/one"], "https://huggingface.co/next") : page(["b/two"]),
    );
    const state = new ExploreState();

    await state.search();
    await state.loadMore();

    expect(state.items.map((i) => i.model.id)).toEqual(["a/one", "b/two"]);
    expect(state.next).toBeNull();
  });

  it("explore_state_load_more_skips_duplicates", async () => {
    mockIPC((cmd) =>
      cmd === "hf_search"
        ? page(["a/1", "a/2"], "https://huggingface.co/next")
        : page(["a/2", "b/1", "b/1"], "https://huggingface.co/last"),
    );
    const state = new ExploreState();

    await state.search();
    await state.loadMore();

    expect(state.items.map((i) => i.model.id)).toEqual(["a/1", "a/2", "b/1"]);
    expect(state.next).toBe("https://huggingface.co/last");
  });

  it("explore_state_translates_error", async () => {
    mockIPC(() => {
      throw { code: "NotFound", message: "Modelo no encontrado" };
    });
    const state = new ExploreState();

    await state.search();

    expect(state.error).toBe("Modelo no encontrado");
    expect(state.loading).toBe(false);
  });

  it("explore_state_ignores_stale_response", async () => {
    const resolvers: Array<(value: SearchPage) => void> = [];
    mockIPC(
      () =>
        new Promise<SearchPage>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const state = new ExploreState();

    const first = state.search();
    const second = state.search();
    resolvers[1](page(["fresh/model"]));
    await second;
    resolvers[0](page(["stale/model"]));
    await first;

    expect(state.items.map((i) => i.model.id)).toEqual(["fresh/model"]);
  });

  it("explore_state_ignora_rechazo_obsoleto", async () => {
    const calls: string[] = [];
    let rejectFirst: (reason: unknown) => void = () => undefined;
    mockIPC((cmd) => {
      calls.push(cmd);
      if (calls.length > 1) return page(["b/1"]);
      return new Promise<SearchPage>((_resolve, reject) => {
        rejectFirst = reject;
      });
    });
    const state = new ExploreState();

    state.query = "a";
    const first = state.search();
    state.query = "b";
    await state.search();
    rejectFirst({ code: "Network", message: "Sin conexión" });
    await first;
    await state.retry();

    expect(state.error).toBeNull();
    expect(state.items.map((i) => i.model.id)).toEqual(["b/1"]);
    expect(state.loading).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it("explore_state_reintenta_la_busqueda_fallida", async () => {
    const calls: Array<[string, unknown]> = [];
    let failing = true;
    mockIPC((cmd, args) => {
      calls.push([cmd, args]);
      if (failing) throw { code: "Network", message: "Sin conexión" };
      return page(["a/ok"]);
    });
    const state = new ExploreState();
    state.query = "qwen";

    await state.search();
    state.query = "llama";
    failing = false;
    await state.retry();

    expect(calls[1]).toEqual(["hf_search", { query: "qwen", sort: "downloads" }]);
    expect(state.query).toBe("qwen");
    expect(state.error).toBeNull();
  });

  it("explore_state_reintenta_la_pagina_fallida", async () => {
    const calls: Array<[string, unknown]> = [];
    let nextAttempts = 0;
    mockIPC((cmd, args) => {
      calls.push([cmd, args]);
      if (cmd === "hf_search") return page(["a/1"], "u2");
      nextAttempts += 1;
      if (nextAttempts === 1) throw { code: "Network", message: "Sin conexión" };
      return page(["b/1"]);
    });
    const state = new ExploreState();

    await state.search();
    await state.loadMore();
    expect(state.next).toBe("u2");
    await state.retry();

    const nextCalls = calls.filter(([cmd]) => cmd === "hf_search_next");
    expect(nextCalls).toEqual([
      ["hf_search_next", { nextUrl: "u2" }],
      ["hf_search_next", { nextUrl: "u2" }],
    ]);
    expect(calls.filter(([cmd]) => cmd === "hf_search")).toHaveLength(1);
    expect(state.items.map((i) => i.model.id)).toEqual(["a/1", "b/1"]);
  });

  it("explore_state_reintentar_sin_fallo_no_hace_nada", async () => {
    const calls: string[] = [];
    mockIPC((cmd) => {
      calls.push(cmd);
      return page([]);
    });
    const state = new ExploreState();

    await state.retry();

    expect(calls).toEqual([]);
  });

  it("explore_state_start_pide_lo_mas_descargado", async () => {
    const calls: Array<[string, unknown]> = [];
    mockIPC((cmd, args) => {
      calls.push([cmd, args]);
      return page(["a/1"]);
    });
    const state = new ExploreState();

    await state.start();

    expect(calls).toEqual([["hf_search", { query: "", sort: "downloads" }]]);
    expect(state.items.map((i) => i.model.id)).toEqual(["a/1"]);
  });

  it("explore_state_start_dos_veces_una_peticion", async () => {
    const calls: string[] = [];
    mockIPC((cmd) => {
      calls.push(cmd);
      return page(["a/1"]);
    });
    const state = new ExploreState();

    await state.start();
    await state.start();

    expect(calls).toEqual(["hf_search"]);
  });

  it("explore_state_search_reemplaza_ocultos", async () => {
    const pages = [
      { ...page(["a/1"]), hidden: { no_fit: 2, unknown_size: 1 } },
      { ...page(["b/1"]), hidden: { no_fit: 0, unknown_size: 1 } },
    ];
    mockIPC(() => pages.shift());
    const state = new ExploreState();

    await state.search();
    await state.search();

    expect(state.hidden).toEqual({ no_fit: 0, unknown_size: 1 });
  });

  it("explore_state_load_more_suma_ocultos", async () => {
    mockIPC((cmd) =>
      cmd === "hf_search"
        ? { ...page(["a/1"], "u2"), hidden: { no_fit: 2, unknown_size: 1 } }
        : { ...page(["b/1"]), hidden: { no_fit: 1, unknown_size: 0 } },
    );
    const state = new ExploreState();

    await state.search();
    await state.loadMore();

    expect(state.hidden).toEqual({ no_fit: 3, unknown_size: 1 });
  });

  it("explore_state_fit_filter_de_la_ultima_pagina", async () => {
    mockIPC((cmd) =>
      cmd === "hf_search"
        ? page(["a/1"], "u2")
        : { ...page(["b/1"]), fit_filter: false },
    );
    const state = new ExploreState();

    await state.search();
    expect(state.fitFilter).toBe(true);
    await state.loadMore();

    expect(state.fitFilter).toBe(false);
  });

  it("explore_state_respuesta_obsoleta_no_suma_ocultos", async () => {
    const pending: Record<string, (value: SearchPage) => void> = {};
    mockIPC(
      (cmd) =>
        new Promise<SearchPage>((resolve) => {
          pending[cmd] = resolve;
        }),
    );
    const state = new ExploreState();
    state.next = "u2";

    const more = state.loadMore();
    const fresh = state.search();
    pending["hf_search"]({
      ...page(["fresh/1"]),
      hidden: { no_fit: 1, unknown_size: 1 },
    });
    await fresh;
    pending["hf_search_next"]({
      ...page(["stale/1"]),
      hidden: { no_fit: 5, unknown_size: 5 },
    });
    await more;

    expect(state.hidden).toEqual({ no_fit: 1, unknown_size: 1 });
  });

  it("explore_state_busqueda_durante_carga_de_mas", async () => {
    const pending: Record<string, (value: SearchPage) => void> = {};
    mockIPC(
      (cmd) =>
        new Promise<SearchPage>((resolve) => {
          pending[cmd] = resolve;
        }),
    );
    const state = new ExploreState();
    state.items = [item("old/1")];
    state.next = "u2";

    const more = state.loadMore();
    const fresh = state.search();
    pending["hf_search"](page(["fresh/1"]));
    await fresh;
    pending["hf_search_next"](page(["stale/1"]));
    await more;

    expect(state.items.map((i) => i.model.id)).toEqual(["fresh/1"]);
    expect(state.loading).toBe(false);
  });
});
