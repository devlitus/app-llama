import { errorMessage } from "../errors";
import { hfSearch, hfSearchNext } from "./api";
import type { HiddenCounts, SearchItem, SearchPage, SortBy } from "./types";

// HF pagina por un cursor sobre métricas que cambian: un modelo puede reaparecer
// en una página posterior y la clave del `{#each}` debe ser única.
function withoutRepeated(current: SearchItem[], incoming: SearchItem[]): SearchItem[] {
  return incoming.reduce(
    (merged, item) =>
      merged.some((known) => known.model.id === item.model.id) ? merged : [...merged, item],
    current,
  );
}

type FailedOperation = { kind: "search"; query: string; sort: SortBy } | { kind: "loadMore" };

export class ExploreState {
  query = $state("");
  sort = $state<SortBy>("downloads");
  items = $state<SearchItem[]>([]);
  next = $state<string | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  searched = $state(false);
  hidden = $state<HiddenCounts>({ no_fit: 0, unknown_size: 0 });
  fitFilter = $state(true);

  // Cada búsqueda nueva invalida las respuestas de las anteriores.
  private generation = 0;

  // Última operación fallida, con los valores con los que se lanzó.
  private failed: FailedOperation | null = null;

  private started = false;

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await this.search();
  }

  async search(): Promise<void> {
    const generation = ++this.generation;
    const { query, sort } = this;
    await this.fetch(
      generation,
      { kind: "search", query, sort },
      () => hfSearch(query, sort),
      (page) => {
        this.items = page.items;
        this.hidden = page.hidden;
        this.searched = true;
      },
    );
  }

  async loadMore(): Promise<void> {
    const next = this.next;
    if (this.loading || next === null) return;
    await this.fetch(this.generation, { kind: "loadMore" }, () => hfSearchNext(next), (page) => {
      this.items = withoutRepeated(this.items, page.items);
      this.hidden = {
        no_fit: this.hidden.no_fit + page.hidden.no_fit,
        unknown_size: this.hidden.unknown_size + page.hidden.unknown_size,
      };
    });
  }

  async retry(): Promise<void> {
    const failed = this.failed;
    if (failed === null) return;
    if (failed.kind === "loadMore") {
      await this.loadMore();
      return;
    }
    this.query = failed.query;
    this.sort = failed.sort;
    await this.search();
  }

  private async fetch(
    generation: number,
    operation: FailedOperation,
    request: () => Promise<SearchPage>,
    apply: (page: SearchPage) => void,
  ): Promise<void> {
    this.loading = true;
    this.error = null;
    this.failed = null;
    try {
      const page = await request();
      if (generation !== this.generation) return;
      apply(page);
      this.next = page.next;
      this.fitFilter = page.fit_filter;
    } catch (failure) {
      if (generation === this.generation) {
        this.error = errorMessage(failure);
        this.failed = operation;
      }
    } finally {
      if (generation === this.generation) this.loading = false;
    }
  }
}
