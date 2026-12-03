<script lang="ts">
  import { onMount } from "svelte";
  import LibraryModelDetail from "./LibraryModelDetail.svelte";
  import type { LibraryEntry } from "./types";

  interface Props {
    entry: LibraryEntry;
    onClose: () => void;
  }

  const { entry, onClose }: Props = $props();

  const TITLE_ID = "library-detail-title";

  let closeButton: HTMLButtonElement;

  onMount(() => closeButton.focus());

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") onClose();
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<div class="drawer-scrim" aria-hidden="true" onclick={onClose}></div>
<div class="library-drawer" role="dialog" aria-labelledby={TITLE_ID}>
  <div class="drawer-bar">
    <button type="button" class="icon-button" aria-label="Cerrar detalle" bind:this={closeButton} onclick={onClose}>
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
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  </div>
  <LibraryModelDetail {entry} headingId={TITLE_ID} />
</div>
