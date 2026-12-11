<script lang="ts">
  import { onMount } from "svelte";
  import { errorMessage } from "../errors";
  import StatusDot from "../settings/StatusDot.svelte";
  import { runtimeDot } from "../settings/view-model";
  import * as api from "./api";
  import type { BackendChoice, HardwareInfo, ProgressEvent, RuntimeStatus, UpdateInfo } from "./types";
  import {
    backendHint,
    backendOptions,
    externalBinaryFilters,
    hardwareChips,
    primaryAction,
    progressLabel,
    progressPercent,
    runtimeSummary,
  } from "./view-model";

  interface Props {
    onStatusChange?: (status: RuntimeStatus) => void;
  }

  let { onStatusChange }: Props = $props();

  let hardware = $state<HardwareInfo | null>(null);
  let status = $state<RuntimeStatus | null>(null);
  let update = $state<UpdateInfo | null>(null);
  let selected = $state<BackendChoice>("auto");
  let progress = $state<ProgressEvent | null>(null);
  let busy = $state(false);
  let installing = $state(false);
  let error = $state<string | null>(null);

  const card = $derived(status ? { status, action: primaryAction(status, update, selected) } : null);
  const options = $derived(backendOptions(update));
  const hint = $derived(backendHint(update));

  async function guarded(task: () => Promise<void>): Promise<void> {
    error = null;
    try {
      await task();
    } catch (failure) {
      error = errorMessage(failure);
    }
  }

  async function exclusive(task: () => Promise<void>): Promise<void> {
    busy = true;
    try {
      await guarded(task);
    } finally {
      busy = false;
    }
  }

  async function refreshStatus(): Promise<void> {
    status = await api.runtimeStatus();
    onStatusChange?.(status);
    update = null;
    selected = "auto";
  }

  async function installWithProgress(): Promise<void> {
    const unlisten = await api.onRuntimeProgress((event) => (progress = event));
    try {
      await api.runtimeInstall(selected);
      await refreshStatus();
    } finally {
      unlisten();
    }
  }

  function install(): Promise<void> {
    return exclusive(async () => {
      installing = true;
      progress = null;
      try {
        await installWithProgress();
      } finally {
        installing = false;
        progress = null;
      }
    });
  }

  function runAction(): Promise<void> {
    const kind = card?.action.kind;
    if (kind === "install") return install();
    if (kind !== "check") return Promise.resolve();
    return exclusive(async () => {
      update = await api.runtimeCheckUpdate();
    });
  }

  function useExternal(): Promise<void> {
    return exclusive(async () => {
      const path = await api.pickExternalBinary(externalBinaryFilters(hardware?.os));
      if (path === null) return;
      await api.runtimeUseExternal(path);
      await refreshStatus();
    });
  }

  function cancel(): Promise<void> {
    return guarded(() => api.runtimeCancelInstall());
  }

  onMount(() => {
    void guarded(async () => {
      hardware = await api.runtimeHardware();
    });
    void guarded(refreshStatus);
  });
</script>

{#if card}
  {@const summary = runtimeSummary(card.status)}
  <div class="settings-card">
    <div>
      <p class="settings-card-title"><StatusDot tone={runtimeDot(card.status).tone} />{summary.title}</p>
      <p class="settings-card-detail">{summary.detail}</p>
    </div>
    <button
      type="button"
      class={card.action.kind === "none" ? "button-secondary" : "button-primary"}
      onclick={runAction}
      disabled={!card.action.enabled || busy}
    >
      {card.action.label}
    </button>
  </div>
{/if}

{#if hardware}
  <section aria-labelledby="settings-hardware-title">
    <h3 id="settings-hardware-title">Hardware detectado</h3>
    <ul class="settings-chips" aria-labelledby="settings-hardware-title">
      {#each hardwareChips(hardware) as chip, index (index)}
        <li class="settings-chip">{chip}</li>
      {/each}
    </ul>
  </section>
{/if}

<fieldset class="settings-backend" disabled={busy} aria-describedby={hint && !installing ? "backend-hint" : undefined}>
  <legend>Backend</legend>
  <div class="settings-backend-grid">
    {#each options as option (option.value)}
      <label class="settings-backend-card">
        <input
          type="radio"
          name="runtime-backend"
          value={option.value}
          bind:group={selected}
          aria-labelledby="backend-label-{option.value}"
          aria-describedby="backend-option-hint-{option.value}"
        />
        <span class="settings-backend-label" id="backend-label-{option.value}">{option.label}</span>
        <span class="settings-backend-hint" id="backend-option-hint-{option.value}">{option.hint}</span>
      </label>
    {/each}
  </div>
</fieldset>

{#if hint && !installing}
  <p id="backend-hint" class="settings-help">{hint}</p>
{/if}

{#if installing}
  <div class="settings-progress">
    {#if progress}
      <p>{progressLabel(progress)}</p>
      <progress value={progressPercent(progress) ?? undefined} max="100"></progress>
    {/if}
    <button type="button" class="button-secondary" onclick={cancel}>Cancelar</button>
  </div>
{/if}

{#if error}
  <p class="error-text" role="alert">{error}</p>
{/if}

<div class="settings-external">
  <p>¿Ya tienes un llama-server compilado? Úsalo en lugar del gestionado.</p>
  <button type="button" class="button-secondary" onclick={useExternal} disabled={busy}>Usar binario existente…</button>
</div>
