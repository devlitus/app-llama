<script lang="ts">
  import { failureMessage } from "./format";
  import type { UnitView } from "./store.svelte";
  import {
    ACTION_LABELS,
    runUnitCommand,
    toActionError,
    visibleActionError,
    type ActionError,
  } from "./unit-actions";
  import type { DownloadId } from "./types";

  interface Props {
    unit: UnitView;
    onRemove: (id: DownloadId) => void;
  }

  let { unit, onRemove }: Props = $props();

  let failedAction = $state<ActionError | null>(null);

  const actionError = $derived(visibleActionError(failedAction, unit.version));
  const reason = $derived(typeof unit.state === "object" ? failureMessage(unit.state.Failed) : "");

  async function retry(): Promise<void> {
    const { id, version } = unit;
    failedAction = null;
    failedAction = toActionError(await runUnitCommand("retry", id), version);
  }
</script>

<div class="download-alert" role="alert">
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
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v6M12 16.5v.5" />
  </svg>
  <div class="download-alert-text">
    <strong>{unit.display_name}</strong>
    <span class="download-alert-reason">{reason}</span>
    {#if actionError !== null}
      <p class="error-text">{actionError}</p>
    {/if}
  </div>
  <div class="download-alert-actions">
    <button type="button" class="button-primary" onclick={retry}>{ACTION_LABELS.retry}</button>
    <button type="button" class="button-secondary" onclick={() => onRemove(unit.id)}>
      {ACTION_LABELS.remove}
    </button>
  </div>
</div>
