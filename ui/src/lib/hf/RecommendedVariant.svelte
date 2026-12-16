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

<section class="recommended-card" aria-label="Recomendado para tu equipo">
  <h3>Recomendado para tu equipo</h3>
  <div class="recommended-body">
    <div class="recommended-info">
      <div class="variant-fit-line">
        <span class="quant">{variant.quant ?? "desconocida"}</span>
        {#if tone !== null}
          <span class={`fit-text-${tone}`}>{fitLabel(view.fit)}</span>
        {/if}
        <span class="variant-size">
          {formatGiB(variant.total_bytes)}
          {#if variant.parts.length > 1}
            <span>{variant.parts.length} partes</span>
          {/if}
        </span>
      </div>
      {#if usage !== null}
        <meter class={`memory-bar fit-${tone}`} min="0" max="100" value={usage.percent} aria-label={usage.label}></meter>
      {/if}
      <span class="variant-estimate">{estimateLabel(view.estimate)}</span>
    </div>
    <button type="button" class="button-primary" onclick={download}>Descargar</button>
  </div>
</section>
