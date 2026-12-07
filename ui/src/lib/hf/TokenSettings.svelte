<script lang="ts">
  import { onMount } from "svelte";
  import { errorMessage } from "../errors";
  import * as api from "./api";
  import StatusDot from "../settings/StatusDot.svelte";
  import { tokenDot } from "../settings/view-model";
  import type { TokenStatus } from "./types";
  import { isValidTokenFormat, tokenSaveErrorMessage, tokenStatusLabel } from "./view-model";

  const FORMAT_HINT = "El token debe empezar por hf_ y tener al menos 30 caracteres alfanuméricos más";
  const NO_TOKEN: TokenStatus = { present: false, user: null, invalid: false };

  interface Props {
    onStatusChange?: (status: TokenStatus) => void;
  }

  let { onStatusChange }: Props = $props();

  let status = $state<TokenStatus | null>(null);
  let token = $state("");
  let busy = $state(false);
  let error = $state<string | null>(null);

  function publish(next: TokenStatus): void {
    status = next;
    onStatusChange?.(next);
  }

  async function exclusive(task: () => Promise<void>, describe: (failure: unknown) => string): Promise<void> {
    busy = true;
    error = null;
    try {
      await task();
    } catch (failure) {
      error = describe(failure);
    } finally {
      busy = false;
    }
  }

  async function submit(): Promise<void> {
    if (!isValidTokenFormat(token)) {
      error = FORMAT_HINT;
      return;
    }
    const candidate = token.trim();
    await exclusive(async () => {
      const identity = await api.hfTokenSave(candidate);
      publish({ present: true, user: identity.name, invalid: false });
      token = "";
    }, tokenSaveErrorMessage);
  }

  function remove(): Promise<void> {
    return exclusive(async () => {
      await api.hfTokenDelete();
      publish(NO_TOKEN);
    }, errorMessage);
  }

  onMount(() => {
    api.hfTokenStatus().then(
      publish,
      (failure) => (error = errorMessage(failure)),
    );
  });
</script>

<div class="settings-card">
  <p class="settings-card-title"><StatusDot tone={tokenDot(status).tone} />{tokenStatusLabel(status)}</p>
  {#if status?.present}
    <button type="button" class="button-secondary settings-danger-button" onclick={remove} disabled={busy}>
      Borrar token
    </button>
  {/if}
</div>

<label for="hf-token">{status?.present ? "Sustituir token" : "Token de acceso"}</label>
<div class="settings-token-row">
  <input id="hf-token" type="password" bind:value={token} autocomplete="off" disabled={busy} />
  <button type="button" class="button-primary" onclick={submit} disabled={busy}>Guardar</button>
</div>

<p class="settings-help">
  Los tokens de Hugging Face empiezan por hf_. Se guardan en el llavero del sistema, no en la app.
</p>

{#if error}
  <p class="error-text" role="alert">{error}</p>
{/if}
