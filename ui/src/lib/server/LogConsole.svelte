<script lang="ts">
  import type { LogLine } from "./types";
  import { droppedLabel } from "./view-model";

  interface Props {
    lines: readonly LogLine[];
    dropped: number;
    onClear: () => void;
  }

  const { lines, dropped, onClear }: Props = $props();

  // Margen para considerar "al final" pese al redondeo de los píxeles fraccionarios.
  const BOTTOM_TOLERANCE_PX = 4;

  let viewport = $state<HTMLElement>();
  // No es reactivo a propósito: el efecto solo debe reaccionar a las líneas nuevas.
  let following = true;

  const droppedText = $derived(droppedLabel(dropped));

  function trackScroll(): void {
    if (viewport === undefined) return;
    const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    following = distance <= BOTTOM_TOLERANCE_PX;
  }

  $effect(() => {
    if (lines.length > 0 && following && viewport !== undefined) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  });
</script>

<section aria-label="Consola del servidor">
  <div class="log-toolbar">
    {#if droppedText !== null}<span>{droppedText}</span>{/if}
    <button type="button" onclick={onClear}>Limpiar vista</button>
  </div>
  <div class="log-console" role="log" bind:this={viewport} onscroll={trackScroll}>
    {#each lines as entry (entry.seq)}
      <div class="log-line" class:stderr={entry.stream === "Stderr"}>{entry.text}</div>
    {/each}
  </div>
</section>
