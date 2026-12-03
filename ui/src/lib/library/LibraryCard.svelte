<script lang="ts">
  import { formatBytes } from "../downloads/format";
  import { statusLabel } from "./format";
  import type { LibraryEntry } from "./types";
  import { cardSpecs, deleteLabel, revealLabel, statusTone } from "./view-model";

  interface Props {
    entry: LibraryEntry;
    onSelect: (id: string, trigger: HTMLButtonElement) => void;
    onReveal: (id: string) => void;
    onDelete: (entry: LibraryEntry) => void;
  }

  const { entry, onSelect, onReveal, onDelete }: Props = $props();

  const specs = $derived(cardSpecs(entry.summary));
  const quantization = $derived(entry.summary?.quantization ?? null);
  const tone = $derived(statusTone(entry.status));
</script>

<li class="library-card" class:tone-warning={tone === "warning"} class:tone-danger={tone === "danger"}>
  <h2 class="card-title">
    <button
      type="button"
      class="card-open"
      aria-haspopup="dialog"
      onclick={(event) => onSelect(entry.id, event.currentTarget)}
    >
      {entry.display_name}
    </button>
  </h2>
  {#if specs !== "" || quantization !== null}
    <p class="card-chips">
      {#if specs !== ""}
        <span class="chip">{specs}</span>
      {/if}
      {#if quantization !== null}
        <span class="chip chip-quant">{quantization}</span>
      {/if}
    </p>
  {/if}
  {#if tone !== null}
    <p class="card-status card-status-{tone}">
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3l10 18H2z" />
        <path d="M12 10v5M12 18v.01" />
      </svg>
      <span>{statusLabel(entry.status)}</span>
    </p>
  {/if}
  <div class="card-footer">
    <span class="card-size">{formatBytes(entry.total_bytes)}</span>
    <div class="card-actions">
      {#if entry.status !== "Missing"}
        <button
          type="button"
          class="icon-button"
          title="Abrir carpeta"
          aria-label={revealLabel(entry.display_name)}
          onclick={() => onReveal(entry.id)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
        </button>
      {/if}
      <button
        type="button"
        class="icon-button"
        title="Borrar"
        aria-label={deleteLabel(entry.display_name)}
        onclick={() => onDelete(entry)}
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  </div>
</li>
