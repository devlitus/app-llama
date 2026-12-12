<script lang="ts">
  import { downloadsEnqueueHf } from "../lib/downloads/api";
  import { errorMessage } from "../lib/errors";
  import { ExploreState } from "../lib/hf/explore-state.svelte";
  import ModelCard from "../lib/hf/ModelCard.svelte";
  import ModelDetail from "../lib/hf/ModelDetail.svelte";
  import type { DownloadRequest, Fit, SortBy } from "../lib/hf/types";
  import { fitLabel, fitTone } from "../lib/hf/view-model";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import "../lib/hf/explore.css";

  interface Props {
    onNavigate?: (id: SectionId) => void;
  }

  let { onNavigate }: Props = $props();

  const explore = new ExploreState();
  let selectedRepoId = $state<string | null>(null);
  let downloadError = $state<string | null>(null);

  const SORT_OPTIONS: { value: SortBy; label: string }[] = [
    { value: "downloads", label: "Descargas" },
    { value: "likes", label: "Likes" },
  ];
  const LEGEND_FITS: Fit[] = ["Gpu", "Ram", "NoFit"];

  const showInitialHint = $derived(!explore.searched && !explore.loading && explore.error === null);
  const showNoResults = $derived(
    explore.searched && explore.items.length === 0 && !explore.loading && explore.error === null,
  );

  async function enqueue(request: DownloadRequest): Promise<void> {
    const repoId = selectedRepoId;
    try {
      await downloadsEnqueueHf(request);
      onNavigate?.("downloads");
    } catch (failure) {
      if (selectedRepoId === repoId) downloadError = errorMessage(failure);
    }
  }

  function select(repoId: string): void {
    selectedRepoId = repoId;
    downloadError = null;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter") void explore.search();
  }
</script>

<div class="explore">
  <div class="explore-list">
    <header class="explore-header">
      <h1>{sectionLabel("explore")}</h1>
      <label class="sort-field">
        Ordenar
        <select aria-label="Ordenar por" bind:value={explore.sort} onchange={() => explore.search()}>
          {#each SORT_OPTIONS as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
    </header>

    <div class="search-field">
      <input
        type="search"
        placeholder="Buscar modelos GGUF"
        aria-label="Buscar modelos"
        bind:value={explore.query}
        onkeydown={onKeydown}
      />
      <button type="button" class="search-button" aria-label="Buscar" onclick={() => explore.search()}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
      </button>
    </div>

    {#if explore.error}
      <p role="alert" class="error-text">{explore.error}</p>
      <button type="button" class="button-secondary" onclick={() => explore.retry()}>Reintentar</button>
    {:else if showNoResults}
      <p class="empty-state">Sin resultados</p>
    {:else if showInitialHint}
      <p class="empty-state">Busca modelos GGUF por nombre y pulsa Enter</p>
    {:else if explore.loading && explore.items.length === 0}
      <p class="empty-state">Buscando…</p>
    {/if}

    {#if explore.items.length > 0}
      <ul class="result-list" aria-label="Resultados">
        {#each explore.items as item (item.model.id)}
          <li><ModelCard {item} selected={item.model.id === selectedRepoId} onSelect={select} /></li>
        {/each}
      </ul>

      <p class="fit-legend">
        {#each LEGEND_FITS as fit (fit)}
          <span class="fit-legend-item">
            <span class="fit-dot fit-{fitTone(fit)}" aria-hidden="true"></span>
            {fitLabel(fit)}
          </span>
        {/each}
      </p>
    {/if}

    {#if explore.next !== null}
      <button type="button" class="button-secondary" onclick={() => explore.loadMore()} disabled={explore.loading}>
        Cargar más
      </button>
    {/if}
  </div>

  <section class="explore-detail" aria-label="Detalle del modelo">
    {#if selectedRepoId === null}
      <p class="empty-state">Selecciona un modelo de la lista para ver sus cuantizaciones y si caben en tu equipo</p>
    {:else}
      {#if downloadError !== null}
        <p role="alert" class="error-text">{downloadError}</p>
      {/if}
      {#key selectedRepoId}
        <ModelDetail repoId={selectedRepoId} onDownload={enqueue} />
      {/key}
    {/if}
  </section>
</div>
