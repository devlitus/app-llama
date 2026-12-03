<script lang="ts">
  import { formatBytes } from "./format";
  import { actionsFor, type UnitAction, type UnitView } from "./store.svelte";
  import { ACTION_LABELS, runUnitCommand } from "./unit-actions";
  import {
    focusEyebrow,
    focusSubtitle,
    isVerifying,
    mainProgress,
    phaseSteps,
    progressPercent,
  } from "./view-model";

  interface Props {
    unit: UnitView;
  }

  let { unit }: Props = $props();

  let actionError = $state<string | null>(null);

  const main = $derived(mainProgress(unit));
  const verify = $derived(isVerifying(unit) ? unit.progress?.verify : undefined);

  async function run(action: Exclude<UnitAction, "remove">): Promise<void> {
    actionError = null;
    actionError = await runUnitCommand(action, unit.id);
  }
</script>

<div class="focus-body">
  <p class="focus-eyebrow">{focusEyebrow(unit)}</p>
  <h2>{unit.display_name}</h2>
  <p class="focus-subtitle">{focusSubtitle(unit)}</p>

  <div class="focus-figures">
    <span class="focus-percent">{progressPercent(main.value, main.max)} %</span>
    <span class="focus-bytes">{formatBytes(main.value)} de {formatBytes(main.max)}</span>
  </div>
  <progress class="progress-bar progress-thick" aria-label="Descarga" max={main.max} value={main.value}
  ></progress>

  <ol class="phases" aria-label="Fases">
    {#each phaseSteps(unit) as step (step.id)}
      <li
        class="phase phase-{step.id} phase-{step.status}"
        aria-current={step.status === "current" ? "step" : undefined}
      >
        <strong>{step.label}</strong>
        <span class="phase-detail">{step.detail}</span>
        {#if step.id === "verify" && verify}
          <progress
            class="progress-bar progress-thin tone-success"
            aria-label="Verificación"
            max={verify.total_bytes}
            value={verify.downloaded_bytes}
          ></progress>
        {/if}
      </li>
    {/each}
  </ol>

  {#if actionError !== null}
    <p class="error-text" role="alert">{actionError}</p>
  {/if}
  <div class="focus-actions">
    {#each actionsFor(unit.state) as action (action)}
      {#if action !== "remove"}
        <button type="button" class="button-secondary" onclick={() => run(action)}>
          {ACTION_LABELS[action]}
        </button>
      {/if}
    {/each}
  </div>
</div>
