<script lang="ts">
  import type { UnlistenFn } from "@tauri-apps/api/event";
  import { onMount } from "svelte";
  import { onDownloadState } from "../lib/downloads/api";
  import { errorMessage } from "../lib/errors";
  import { confirmDelete, libraryDelete, libraryList, libraryReveal } from "../lib/library/api";
  import { deleteConfirmation } from "../lib/library/format";
  import ImportPanel from "../lib/library/ImportPanel.svelte";
  import LibraryModelDetail from "../lib/library/LibraryModelDetail.svelte";
  import ModelsDirPicker from "../lib/library/ModelsDirPicker.svelte";
  import ModelRow from "../lib/library/ModelRow.svelte";
  import type { LibraryEntry } from "../lib/library/types";
  import { sectionLabel } from "../lib/navigation";

  let entries = $state<LibraryEntry[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let selectedId = $state<string | null>(null);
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
      error = null;
    } catch (failure) {
      if (request !== latestRequest) return;
      error = errorMessage(failure);
    }
    loading = false;
  }

  async function reveal(id: string): Promise<void> {
    error = null;
    try {
      await libraryReveal(id);
    } catch (failure) {
      error = errorMessage(failure);
    }
  }

  // Tras un borrado fallido (p. ej. parcial) también se recarga: algunos ficheros pueden haber desaparecido.
  async function remove(entry: LibraryEntry): Promise<void> {
    if (!(await confirmDelete(deleteConfirmation(entry)))) return;
    let failure: string | null = null;
    try {
      await libraryDelete(entry.id);
    } catch (cause) {
      failure = errorMessage(cause);
    }
    await load();
    if (failure !== null) error = failure;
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
      .catch((failure) => (error = errorMessage(failure)));
    void load();

    return () => {
      active = false;
      unlisten?.();
    };
  });
</script>

<h1>{sectionLabel("library")}</h1>

{#if error !== null}
  <p role="alert">{error}</p>
{/if}

{#if loading}
  <p>Cargando biblioteca…</p>
{:else if entries.length > 0}
  <table>
    <thead>
      <tr>
        <th scope="col">Modelo</th>
        <th scope="col">Arquitectura</th>
        <th scope="col">Parámetros</th>
        <th scope="col">Cuantización</th>
        <th scope="col">Contexto</th>
        <th scope="col">Tamaño</th>
        <th scope="col">Shards</th>
        <th scope="col">Estado</th>
      </tr>
    </thead>
    <tbody>
      {#each entries as entry (entry.id)}
        <ModelRow
          {entry}
          selected={entry.id === selectedId} onSelect={(id) => (selectedId = id)}
          onReveal={reveal}
          onDelete={remove}
        />
      {/each}
    </tbody>
  </table>
{:else if error === null}
  <p>No hay modelos en la biblioteca</p>
{/if}

{#if selected !== null}
  <LibraryModelDetail entry={selected} headingId="library-detail-title" />
{/if}

<ModelsDirPicker onChanged={() => void load()} />
<ImportPanel onImported={() => void load()} />
