<script lang="ts">
  import type { UnlistenFn } from "@tauri-apps/api/event";
  import { onMount, tick } from "svelte";
  import { onDownloadState } from "../lib/downloads/api";
  import { errorMessage } from "../lib/errors";
  import { confirmDelete, libraryDelete, libraryList, libraryReveal } from "../lib/library/api";
  import { deleteConfirmation } from "../lib/library/format";
  import ImportPanel from "../lib/library/ImportPanel.svelte";
  import LibraryCard from "../lib/library/LibraryCard.svelte";
  import ModelDrawer from "../lib/library/ModelDrawer.svelte";
  import type { LibraryEntry } from "../lib/library/types";
  import { sectionLabel } from "../lib/navigation";
  import "../lib/library/library.css";

  let entries = $state<LibraryEntry[]>([]);
  let loading = $state(true);
  // Tres fuentes de error independientes: una recarga no debe borrar el aviso de una acción ni el del oyente.
  let listError = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let listenError = $state<string | null>(null);
  let selectedId = $state<string | null>(null);
  let deletingId: string | null = null;
  let trigger: HTMLElement | null = null;
  let title: HTMLElement | undefined;
  let latestRequest = 0;

  const selected = $derived(entries.find((entry) => entry.id === selectedId) ?? null);

  // Solo la última petición actualiza la vista: una respuesta antigua tardía no pisa a la nueva.
  async function load(): Promise<void> {
    latestRequest += 1;
    const request = latestRequest;
    try {
      const list = await libraryList();
      if (request !== latestRequest) return;
      entries = list;
      listError = null;
      if (!list.some((entry) => entry.id === selectedId)) await dropVanishedSelection();
    } catch (failure) {
      if (request !== latestRequest) return;
      listError = errorMessage(failure);
    }
    loading = false;
  }

  // Si el panel abierto desaparece con el foco dentro, el foco se lleva al título para no perderlo en `body`.
  async function dropVanishedSelection(): Promise<void> {
    if (selectedId === null) return;
    selectedId = null;
    trigger = null;
    await tick();
    title?.focus();
  }

  function openDetail(id: string, opener: HTMLElement): void {
    selectedId = id;
    trigger = opener;
  }

  // Un elemento inerte no recibe el foco: se espera a que se quite `inert` antes de devolverlo.
  async function closeDetail(): Promise<void> {
    selectedId = null;
    await tick();
    trigger?.focus();
    trigger = null;
  }

  async function reveal(id: string): Promise<void> {
    actionError = null;
    try {
      await libraryReveal(id);
    } catch (failure) {
      actionError = errorMessage(failure);
    }
  }

  async function remove(entry: LibraryEntry): Promise<void> {
    if (deletingId !== null) return;
    deletingId = entry.id;
    actionError = null;
    try {
      if (await confirmDelete(deleteConfirmation(entry))) await deleteAndReload(entry);
    } catch (failure) {
      actionError = errorMessage(failure);
    } finally {
      deletingId = null;
    }
  }

  // Tras un borrado fallido (p. ej. parcial) también se recarga: algunos ficheros pueden haber desaparecido.
  async function deleteAndReload(entry: LibraryEntry): Promise<void> {
    try {
      await libraryDelete(entry.id);
    } catch (failure) {
      actionError = errorMessage(failure);
    }
    await load();
  }

  onMount(() => {
    let active = true;
    let unlisten: UnlistenFn | undefined;

    onDownloadState((snapshot) => {
      if (active && snapshot.state === "Completed") void load();
    })
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
      })
      .catch((failure) => (listenError = errorMessage(failure)));
    void load();

    return () => {
      active = false;
      unlisten?.();
    };
  });
</script>

{#snippet alertText(message: string | null)}
  {#if message !== null}
    <p class="error-text" role="alert">{message}</p>
  {/if}
{/snippet}

<div class="library">
  <div class="library-content" inert={selected !== null}>
    <header class="library-header">
      <h1 bind:this={title} tabindex="-1">{sectionLabel("library")}</h1>
      <ImportPanel onImported={() => void load()} />
    </header>

    {@render alertText(listError)}
    {@render alertText(actionError)}
    {@render alertText(listenError)}

    <div class="library-scroll">
      {#if loading}
        <p class="empty-state">Cargando biblioteca…</p>
      {:else if entries.length > 0}
        <ul class="library-grid" aria-label="Modelos">
          {#each entries as entry (entry.id)}
            <LibraryCard {entry} onSelect={openDetail} onReveal={reveal} onDelete={remove} />
          {/each}
        </ul>
      {:else if listError === null}
        <p class="empty-state">No hay modelos en la biblioteca</p>
      {/if}
    </div>
  </div>

  {#if selected !== null}
    <ModelDrawer entry={selected} onClose={() => void closeDetail()} />
  {/if}
</div>
