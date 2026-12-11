<script lang="ts">
  import type { LibraryEntry } from "../library/types";
  import EndpointBox from "./EndpointBox.svelte";
  import type { StatusView } from "./view-model";

  interface Props {
    title: string;
    models: readonly LibraryEntry[];
    modelId: string;
    view: StatusView;
    endpoint: string | null;
    canStart: boolean;
    canStop: boolean;
    modelLocked: boolean;
    onSelectModel: (id: string) => void;
    onStart: () => void;
    onStop: () => void;
  }

  const {
    title,
    models,
    modelId,
    view,
    endpoint,
    canStart,
    canStop,
    modelLocked,
    onSelectModel,
    onStart,
    onStop,
  }: Props = $props();
</script>

<header class="run-bar">
  <h1>{title}</h1>
  <div class="run-model">
    <label for="run-model">Modelo</label>
    <select id="run-model" value={modelId} disabled={modelLocked} onchange={(event) => onSelectModel(event.currentTarget.value)}>
      <option value="">Elige un modelo</option>
      {#each models as entry (entry.id)}
        <option value={entry.id}>{entry.display_name}</option>
      {/each}
    </select>
  </div>
  <span class="run-status run-status-{view.tone}" role="status">{view.label}</span>
  {#if endpoint !== null}
    <EndpointBox url={endpoint} />
  {/if}
  <div class="run-actions">
    <button type="button" class="button-primary" disabled={!canStart} onclick={onStart}>Iniciar</button>
    <button type="button" class="button-secondary" disabled={!canStop} onclick={onStop}>Parar</button>
  </div>
</header>
