<script lang="ts">
  import type { UnlistenFn } from "@tauri-apps/api/event";
  import { onDestroy } from "svelte";
  import { errorMessage } from "../errors";
  import { libraryImport, onImportProgress, pickGgufFile } from "./api";
  import { fileNameOf } from "./format";
  import type { ImportMode, ImportProgressDto } from "./types";

  interface Props {
    onImported: () => void;
  }

  const { onImported }: Props = $props();

  let picking = $state(false);
  let chosenPath = $state<string | null>(null);
  let importing = $state<ImportMode | null>(null);
  let progress = $state<ImportProgressDto | null>(null);
  let error = $state<string | null>(null);
  let stopListening: UnlistenFn | null = null;

  const busy = $derived(picking || chosenPath !== null || importing !== null);

  function releaseListener(): void {
    stopListening?.();
    stopListening = null;
  }

  async function pick(): Promise<void> {
    if (busy) return;
    picking = true;
    error = null;
    try {
      chosenPath = await pickGgufFile();
    } catch (failure) {
      error = errorMessage(failure);
    } finally {
      picking = false;
    }
  }

  async function runImport(path: string, mode: ImportMode): Promise<void> {
    stopListening = await onImportProgress((update) => (progress = update));
    try {
      await libraryImport(path, mode);
      onImported();
    } finally {
      releaseListener();
    }
  }

  async function start(mode: ImportMode): Promise<void> {
    if (chosenPath === null) return;
    const path = chosenPath;
    chosenPath = null;
    importing = mode;
    progress = null;
    try {
      await runImport(path, mode);
    } catch (failure) {
      error = errorMessage(failure);
    } finally {
      importing = null;
      progress = null;
    }
  }

  onDestroy(releaseListener);
</script>

<section class="import-panel" aria-label="Importar un modelo">
  <button type="button" class="button-primary" onclick={pick} disabled={busy}>Importar</button>

  {#if chosenPath !== null}
    <div class="import-choice" role="group" aria-labelledby="import-choice-question">
      <p id="import-choice-question">¿Cómo quieres importar «{fileNameOf(chosenPath)}»?</p>
      <button type="button" class="button-primary" onclick={() => start("copy")}>Copiar a la biblioteca</button>
      <button type="button" class="button-secondary" onclick={() => start("reference")}>Usar en su ubicación</button>
      <button type="button" class="button-secondary" onclick={() => (chosenPath = null)}>Cancelar importación</button>
    </div>
  {/if}

  {#if importing !== null}
    <p>Importando…</p>
    {#if importing === "copy"}
      <progress aria-label="Progreso de la importación" value={progress?.copied} max={progress?.total}></progress>
    {/if}
  {/if}

  {#if error !== null}
    <p class="error-text" role="alert">{error}</p>
  {/if}
</section>
