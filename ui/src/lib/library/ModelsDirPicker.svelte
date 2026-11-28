<script lang="ts">
  import { onMount } from "svelte";
  import { errorMessage } from "../errors";
  import { libraryModelsDir, librarySetModelsDir, pickModelsDirectory } from "./api";
  import type { ModelsDirDto } from "./types";

  interface Props {
    onChanged: () => void;
  }

  const { onChanged }: Props = $props();

  let dir = $state<ModelsDirDto | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function change(): Promise<void> {
    busy = true;
    error = null;
    try {
      const path = await pickModelsDirectory();
      if (path === null) return;
      dir = await librarySetModelsDir(path);
      onChanged();
    } catch (failure) {
      error = errorMessage(failure);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    libraryModelsDir()
      .then((current) => (dir = current))
      .catch((failure) => (error = errorMessage(failure)));
  });
</script>

<section aria-label="Directorio de modelos">
  {#if dir !== null}
    <p>
      Directorio de modelos: <code>{dir.path}</code>
      {#if dir.is_default}<span>(por defecto)</span>{/if}
    </p>
  {/if}
  <button type="button" onclick={change} disabled={busy}>Cambiar</button>
  <p>Los modelos que ya tengas no se mueven al cambiar de carpeta.</p>
  {#if error !== null}
    <p role="alert">{error}</p>
  {/if}
</section>
