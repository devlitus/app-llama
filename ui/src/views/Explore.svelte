<script lang="ts">
  import { onMount } from "svelte";
  import { downloadsEnqueueHf } from "../lib/downloads/api";
  import { errorMessage } from "../lib/errors";
  import { ExploreState } from "../lib/hf/explore-state.svelte";
  import ModelCard from "../lib/hf/ModelCard.svelte";
  import ModelDetail from "../lib/hf/ModelDetail.svelte";
  import type { DownloadRequest, Fit, SortBy } from "../lib/hf/types";
  import { fitLabel, fitTone, hardwareStrip, hiddenExplanation, hiddenLabel } from "../lib/hf/view-model";
  import { runtimeHardware } from "../lib/runtime/api";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import "../lib/hf/explore.css";

  interface Props {
    onNavigate?: (id: SectionId) => void;
  }

  let { onNavigate }: Props = $props();

  const explore = new ExploreState();
  let selectedRepoId = $state<string | null>(null);
  let downloadError = $state<string | null>(null);
  let hardware = $state<string | null>(null);
  let whyOpen = $state(false);

  const SORT_OPTIONS: { value: SortBy; label: string }[] = [
    { value: "downloads", label: "Descargas" },
    { value: "likes", label: "Likes" },
  ];
  const LEGEND_FITS: Fit[] = ["Gpu", "Ram"];
  const TEXT_CHIP_TITLE = "Modelos de chat de texto, incluidos los multimodales usados solo con texto";
  const HARDWARE_ERROR = "No se pudo detectar el hardware";
  const WHY_ID = "hidden-explanation";

  const hiddenText = $derived(hiddenLabel(explore.hidden));
  const settled = $derived(
    explore.searched && explore.items.length === 0 && !explore.loading && explore.error === null,
  );
  const noneFitMessage = $derived.by(() => {
    if (!settled || hiddenText === null) return null;
    return explore.next !== null
      ? "Ninguno de los modelos revisados cabe en tu equipo"
      : "Ningún resultado cabe en tu equipo";
  });
  const showNoResults = $derived(settled && noneFitMessage === null);

  onMount(() => {
    void explore.start();
    void loadHardware();
  });

  async function loadHardware(): Promise<void> {
    try {
      hardware = hardwareStrip(await runtimeHardware());
    } catch {
      hardware = HARDWARE_ERROR;
    }
  }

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

  function newSearch(): void {
    whyOpen = false;
    void explore.search();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter") newSearch();
  }
</script>

<div class="explore">
  <div class="explore-list">
    <header class="explore-header">
      <h1>{sectionLabel("explore")}</h1>
      <label class="sort-field">
        Ordenar
        <select aria-label="Ordenar por" bind:value={explore.sort} onchange={newSearch}>
          {#each SORT_OPTIONS as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
    </header>

    <div class="search-field">
      <input
        type="search"
        placeholder="Buscar modelos de texto…"
        aria-label="Buscar modelos"
        bind:value={explore.query}
        onkeydown={onKeydown}
      />
      <button type="button" class="search-button" aria-label="Buscar" onclick={newSearch}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
      </button>
    </div>

    <div class="filter-chips">
      <span class="filter-chip" title={TEXT_CHIP_TITLE}>Texto (chat)</span>
      {#if explore.fitFilter}
        <span class="filter-chip">Caben en tu equipo</span>
      {/if}
    </div>

    {#if hardware !== null}
      <p class="hardware-strip">{hardware}</p>
    {/if}

    {#if explore.searched && !explore.fitFilter}
      <p class="notice">No se pudo detectar la memoria del equipo: se muestran todos los modelos sin filtrar</p>
    {/if}

    {#if hiddenText !== null}
      <p class="hidden-summary">
        <span>{hiddenText}</span>
        <button
          type="button"
          class="link-button"
          aria-expanded={whyOpen}
          aria-controls={WHY_ID}
          onclick={() => (whyOpen = !whyOpen)}
        >
          por qué
        </button>
      </p>
      <p id={WHY_ID} class="hidden-explanation" hidden={!whyOpen}>{hiddenExplanation(explore.hidden)}</p>
    {/if}

    {#if explore.error}
      <p role="alert" class="error-text">{explore.error}</p>
      <button type="button" class="button-secondary" onclick={() => explore.retry()}>Reintentar</button>
    {:else if showNoResults}
      <p class="empty-state">Sin resultados</p>
    {:else if noneFitMessage !== null}
      <p class="empty-state">{noneFitMessage}</p>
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
