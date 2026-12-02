<script lang="ts">
  import type { DownloadRequest, MemoryBudget, VariantView } from "./types";
  import { estimateLabel, fitLabel, fitTone, formatGiB, memoryUsage } from "./view-model";

  interface Props {
    view: VariantView;
    budget: MemoryBudget;
    repoId: string;
    revision: string;
    onDownload?: (request: DownloadRequest) => void;
  }

  let { view, budget, repoId, revision, onDownload }: Props = $props();

  const variant = $derived(view.variant);
  const tone = $derived(fitTone(view.fit));
  const usage = $derived(tone === null ? null : memoryUsage(view.estimate, budget));

  function download(): void {
    onDownload?.({ repo_id: repoId, revision, parts: variant.parts });
  }
</script>

<tr
  class:recommended={view.recommended}
  aria-label={view.recommended ? "Recomendada para este equipo" : undefined}
>
  <td>
    <div class="variant-quant">
      <span class="quant">{variant.quant ?? "desconocida"}</span>
      {#if view.recommended}
        <span class="badge">Recomendada</span>
      {/if}
    </div>
  </td>
  <td class="variant-fit">
    <div class="variant-fit-line">
      {#if tone !== null}
        <span class={`fit-text-${tone}`}>{fitLabel(view.fit)}</span>
      {/if}
      <span class="variant-size">
        {formatGiB(variant.total_bytes)}
        {#if variant.parts.length > 1}
          <span>{variant.parts.length} partes</span>
        {/if}
        {#if !variant.complete}
          <span>incompleta</span>
        {/if}
      </span>
    </div>
    {#if usage !== null}
      <meter class={`memory-bar fit-${tone}`} min="0" max="100" value={usage.percent} aria-label={usage.label}></meter>
    {/if}
    <span class="variant-estimate">{estimateLabel(view.estimate)}</span>
  </td>
  <td class="variant-action">
    {#if variant.complete}
      <button type="button" class={view.recommended ? "button-primary" : "button-secondary"} onclick={download}>
        Descargar
      </button>
    {/if}
  </td>
</tr>
