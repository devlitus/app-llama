<script lang="ts">
  import { onMount } from "svelte";
  import { errorMessage } from "../errors";
  import { hfModelDetail } from "./api";
  import type { DownloadRequest, ModelDetail } from "./types";
  import RecommendedVariant from "./RecommendedVariant.svelte";
  import TechSheet from "./TechSheet.svelte";
  import VariantRow from "./VariantRow.svelte";
  import { budgetLegend, detailTags, detailTitle, isMultimodal } from "./view-model";

  interface Props {
    repoId: string;
    onDownload?: (request: DownloadRequest) => void;
  }

  let { repoId, onDownload }: Props = $props();

  let detail = $state<ModelDetail | null>(null);
  let error = $state<string | null>(null);
  let othersOpen = $state(false);
  const tableId = $props.id();

  const recommended = $derived(detail?.variants.find((view) => view.recommended) ?? null);
  const others = $derived(detail?.variants.filter((view) => !view.recommended) ?? []);
  const tableVisible = $derived(recommended === null || othersOpen);
  const tableRows = $derived(recommended === null ? (detail?.variants ?? []) : others);

  const noneFits = $derived(
    detail !== null && recommended === null && detail.variants.some((view) => view.fit === "NoFit"),
  );

  onMount(async () => {
    try {
      detail = await hfModelDetail(repoId);
    } catch (failure) {
      error = errorMessage(failure);
    }
  });
</script>

{#if error !== null}
  <p role="alert">{error}</p>
{:else if detail === null}
  <p>Cargando…</p>
{:else}
  {@const title = detailTitle(detail.info)}
  {#if title.author !== null}
    <p class="detail-author">{title.author}</p>
  {/if}
  <h2>{title.name}</h2>
  {#if title.via !== null}
    <p class="detail-via">vía {title.via}</p>
  {/if}
  <ul class="tags" aria-label="Etiquetas">
    {#each detailTags(detail.info) as tag (tag)}
      <li>{tag}</li>
    {/each}
  </ul>
  {#if isMultimodal(detail.info)}
    <p>Modelo multimodal: en esta app se usa solo con texto</p>
  {/if}
  {#if detail.info.gated !== "Open"}
    <p>
      <span class="badge">Restringido</span>
      Requiere un token de Hugging Face (en Ajustes) y aceptar las condiciones en la web del modelo
    </p>
  {/if}
  {#if noneFits}
    <p>Ninguna cuantización cabe en la memoria de este equipo</p>
  {/if}
  {#if recommended !== null}
    <RecommendedVariant view={recommended} budget={detail.budget} repoId={detail.info.id} revision={detail.revision} {onDownload} />
    {#if others.length > 0}
      <button
        type="button"
        class="button-secondary"
        aria-expanded={othersOpen}
        aria-controls={tableId}
        onclick={() => (othersOpen = !othersOpen)}
      >
        {others.length === 1 ? "Ver otra cuantización" : `Ver otras ${others.length} cuantizaciones`}
      </button>
    {/if}
  {/if}
  <table id={tableId} hidden={!tableVisible}>
    <thead>
      <tr>
        <th>Cuantización</th>
        <th>Encaje y tamaño</th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      {#each tableRows as view (view.variant.parts[0].path)}
        <VariantRow {view} budget={detail.budget} repoId={detail.info.id} revision={detail.revision} {onDownload} />
      {/each}
    </tbody>
  </table>
  <section class="machine" aria-label="Tu equipo">
    <h3>
      <svg class="machine-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="2" />
        <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
      </svg>
      Tu equipo
    </h3>
    <p>{budgetLegend(detail.budget)}</p>
    <p>RAM o VRAM aprox. con contexto de {detail.ctx} tokens</p>
  </section>
  <TechSheet {repoId} />
{/if}
