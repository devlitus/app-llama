<script lang="ts">
  import type { SearchItem } from "./types";
  import {
    fitHintTitle,
    fitTone,
    formatCount,
    isMultimodal,
    resultSubtitle,
    searchRowLabel,
    splitRepoId,
  } from "./view-model";

  interface Props {
    item: SearchItem;
    selected?: boolean;
    onSelect?: (repoId: string) => void;
  }

  let { item, selected = false, onSelect }: Props = $props();

  const model = $derived(item.model);
  const tone = $derived(fitTone(item.hint?.fit ?? null));
  const subtitle = $derived(resultSubtitle(model));
  // La lista solo muestra lo que cabe: «No cabe» no tiene punto.
  const showDot = $derived(tone === "gpu" || tone === "ram");
</script>

<button
  type="button"
  class="result-row"
  aria-label={searchRowLabel(item)}
  aria-current={selected ? "true" : undefined}
  onclick={() => onSelect?.(model.id)}
>
  {#if showDot && item.hint !== null}
    <span class="fit-dot fit-{tone}" aria-hidden="true" title={fitHintTitle(item.hint)}></span>
  {/if}
  <span class="result-main">
    <strong>{splitRepoId(model.id).name}</strong>
    {#if subtitle !== ""}
      <span class="result-subtitle">{subtitle}</span>
    {/if}
  </span>
  <span class="result-counts">
    <span class="result-count">
      <span aria-hidden="true">↓</span>
      <span>{formatCount(model.downloads)}</span>
    </span>
  </span>
  {#if isMultimodal(model)}
    <span class="badge">Multimodal</span>
  {/if}
  {#if model.gated !== "Open"}
    <span class="badge">Restringido</span>
  {/if}
</button>
