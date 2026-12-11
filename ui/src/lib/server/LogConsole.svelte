<script lang="ts">
  import type { LogLine } from "./types";
  import { droppedLabel, emptyLogLabel, logTone, visibleLines, type LogFilter } from "./view-model";

  interface Props {
    lines: readonly LogLine[];
    dropped: number;
    onClear: () => void;
  }

  const { lines, dropped, onClear }: Props = $props();

  // Margen para considerar "al final" pese al redondeo de los píxeles fraccionarios.
  const BOTTOM_TOLERANCE_PX = 4;

  const FILTERS: readonly { value: LogFilter; label: string }[] = [
    { value: "all", label: "Todo" },
    { value: "stderr", label: "Solo stderr" },
  ];

  let viewport = $state<HTMLElement>();
  let filter = $state<LogFilter>("all");
  let following = $state(true);

  const visible = $derived(visibleLines(lines, filter));
  const droppedText = $derived(droppedLabel(dropped));

  function trackScroll(): void {
    if (viewport === undefined) return;
    const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    following = distance <= BOTTOM_TOLERANCE_PX;
  }

  $effect(() => {
    void visible;
    if (following && viewport !== undefined) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  });
</script>

<section class="run-console" aria-label="Consola del servidor">
  <div class="log-toolbar">
    <div role="group" aria-label="Filtro del registro">
      {#each FILTERS as option (option.value)}
        <button
          type="button"
          class="button-secondary"
          aria-pressed={filter === option.value}
          onclick={() => (filter = option.value)}>{option.label}</button
        >
      {/each}
    </div>
    <label>
      <input type="checkbox" role="switch" bind:checked={following} />
      Seguir al final
    </label>
    <button type="button" class="button-secondary" onclick={onClear}>Limpiar vista</button>
  </div>
  <div class="log-console" role="log" bind:this={viewport} onscroll={trackScroll}>
    {#each visible as entry (entry.seq)}
      {@const tone = logTone(entry)}
      <div class="log-line" class:log-error={tone === "error"} class:log-warning={tone === "warning"}>{entry.text}</div>
    {:else}
      <p class="empty-state">{emptyLogLabel(filter)}</p>
    {/each}
  </div>
  {#if droppedText !== null}
    <p class="log-footer">{droppedText}</p>
  {/if}
</section>
