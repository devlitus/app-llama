<script lang="ts">
  import { formatBytes } from "../downloads/format";
  import { NO_VALUE, parametersLabel } from "./format";
  import type { LibraryEntry, ModelOrigin } from "./types";

  interface Props {
    entry: LibraryEntry;
  }

  const { entry }: Props = $props();

  const ORIGIN_LABEL: Record<ModelOrigin, string> = {
    Local: "En el directorio de modelos",
    Referenced: "Referenciado (fichero fuera del directorio de modelos)",
  };

  const summary = $derived(entry.summary);
</script>

<section aria-label="Detalle del modelo">
  <h2>{entry.display_name}</h2>
  <dl>
    <dt>Nombre del modelo</dt>
    <dd>{summary?.name ?? NO_VALUE}</dd>
    <dt>Origen</dt>
    <dd>{ORIGIN_LABEL[entry.origin]}</dd>
    <dt>Parámetros</dt>
    <dd>{parametersLabel(summary)}</dd>
    <dt>Capas</dt>
    <dd>{summary?.block_count ?? NO_VALUE}</dd>
    <dt>Tensores</dt>
    <dd>{summary?.tensor_count ?? NO_VALUE}</dd>
    <dt>Versión de GGUF</dt>
    <dd>{summary?.version ?? NO_VALUE}</dd>
    <dt>Tamaño total</dt>
    <dd>{formatBytes(entry.total_bytes)}</dd>
    <dt>Ficheros</dt>
    <dd>
      <ul>
        {#each entry.files as file (file)}
          <li>{file}</li>
        {/each}
      </ul>
    </dd>
  </dl>

  {#if summary?.chat_template}
    <details>
      <summary>Plantilla de chat</summary>
      <pre>{summary.chat_template}</pre>
    </details>
  {:else}
    <p>Sin plantilla de chat</p>
  {/if}
</section>
