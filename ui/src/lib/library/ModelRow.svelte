<script lang="ts">
  import { formatBytes } from "../downloads/format";
  import { NO_VALUE, parametersLabel, statusLabel } from "./format";
  import type { LibraryEntry } from "./types";

  interface Props {
    entry: LibraryEntry;
    selected: boolean;
    onSelect: (id: string) => void;
    onReveal: (id: string) => void;
    onDelete: (entry: LibraryEntry) => void;
  }

  const { entry, selected, onSelect, onReveal, onDelete }: Props = $props();
</script>

<tr class:selected>
  <td>
    <button type="button" aria-pressed={selected} onclick={() => onSelect(entry.id)}>
      {entry.display_name}
    </button>
  </td>
  <td>{entry.summary?.architecture ?? NO_VALUE}</td>
  <td>{parametersLabel(entry.summary)}</td>
  <td>{entry.summary?.quantization ?? NO_VALUE}</td>
  <td>{entry.summary?.context_length ?? NO_VALUE}</td>
  <td>{formatBytes(entry.total_bytes)}</td>
  <td>{entry.shards}</td>
  <td>{statusLabel(entry.status)}</td>
  <td>
    {#if entry.status !== "Missing"}
      <button type="button" onclick={() => onReveal(entry.id)}>Abrir carpeta</button>
    {/if}
    <button type="button" onclick={() => onDelete(entry)}>Borrar</button>
  </td>
</tr>
