<script lang="ts">
  import { actionsFor, type UnitAction, type UnitView } from "./store.svelte";
  import {
    actionAriaLabel,
    runUnitCommand,
    toActionError,
    visibleActionError,
    type ActionError,
  } from "./unit-actions";
  import { queueProgress, queueStatus } from "./view-model";

  interface Props {
    unit: UnitView;
  }

  let { unit }: Props = $props();

  let failedAction = $state<ActionError | null>(null);

  const actionError = $derived(visibleActionError(failedAction, unit.version));
  const status = $derived(queueStatus(unit));
  const progress = $derived(queueProgress(unit));

  async function run(action: Exclude<UnitAction, "remove">): Promise<void> {
    const { id, version } = unit;
    failedAction = null;
    failedAction = toActionError(await runUnitCommand(action, id), version);
  }
</script>

<li class="queue-item">
  <div class="queue-row">
    <div class="queue-info">
      <strong>{unit.display_name}</strong>
      <span class="status-{status.tone}">{status.text}</span>
    </div>
    <div class="queue-actions">
      {#each actionsFor(unit.state) as action (action)}
        {#if action !== "remove"}
          <button
            type="button"
            class="icon-button"
            aria-label={actionAriaLabel(action, unit.display_name)}
            onclick={() => run(action)}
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
              {#if action === "cancel"}
                <path d="M6 6l12 12M18 6L6 18" />
              {:else if action === "pause"}
                <path d="M9 6v12M15 6v12" />
              {:else}
                <path d="M8 5l11 7-11 7z" />
              {/if}
            </svg>
          </button>
        {/if}
      {/each}
    </div>
  </div>
  {#if progress}
    <progress
      class="progress-bar progress-thin tone-{progress.tone}"
      aria-label={progress.label}
      max={progress.max}
      value={progress.value}
    ></progress>
  {/if}
  {#if actionError !== null}
    <p class="error-text" role="alert">{actionError}</p>
  {/if}
</li>
