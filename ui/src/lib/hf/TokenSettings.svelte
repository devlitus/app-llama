<script lang="ts">
  import { onMount } from "svelte";
  import { errorMessage } from "../errors";
  import * as api from "./api";
  import StatusDot from "../settings/StatusDot.svelte";
  import { tokenDot } from "../settings/view-model";
  import type { TokenStatus } from "./types";
  import { isValidTokenFormat, tokenSaveErrorMessage, tokenStatusLabel, trimToken } from "./view-model";

  const FORMAT_HINT = "El token debe empezar por hf_ y tener al menos 30 caracteres alfanuméricos más";
  const NO_TOKEN: TokenStatus = { present: false, user: null, invalid: false };

  interface Props {
    onStatusChange?: (status: TokenStatus) => void;
  }

  let { onStatusChange }: Props = $props();

  type Load = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; status: TokenStatus };

  let load = $state<Load>({ phase: "loading" });
  let token = $state("");
  let busy = $state(false);
  let error = $state<string | null>(null);

  const status = $derived(load.phase === "ready" ? load.status : null);
  const title = $derived(
    load.phase === "loading"
      ? "Comprobando…"
      : load.phase === "failed"
        ? "No se pudo comprobar el token"
        : tokenStatusLabel(load.status),
  );

  function publish(next: TokenStatus): void {
    load = { phase: "ready", status: next };
    onStatusChange?.(next);
  }

  // Un guardado o borrado ya completado es más reciente que la respuesta inicial.
  function loadInitialStatus(): void {
    api.hfTokenStatus().then(
      (initial) => {
        if (load.phase === "loading") publish(initial);
      },
      (failure) => {
        if (load.phase !== "loading") return;
        load = { phase: "failed" };
        // Una alerta previa responde a una acción del usuario: tiene prioridad.
        error ??= errorMessage(failure);
      },
    );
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
    const candidate = trimToken(token);
    await exclusive(async () => {
      const identity = await api.hfTokenSave(candidate);
      // La carga inicial pudo fallar mientras tanto: su alerta ya no vale.
      error = null;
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

  onMount(loadInitialStatus);
</script>

<div class="settings-card">
  <p class="settings-card-title"><StatusDot tone={tokenDot(status).tone} />{title}</p>
  {#if status?.present}
    <button type="button" class="button-secondary settings-danger-button" onclick={remove} disabled={busy}>
      Borrar token
    </button>
  {/if}
</div>

<label for="hf-token">{status?.present ? "Sustituir token" : "Token de acceso"}</label>
<form
  class="settings-token-row"
  onsubmit={(event) => {
    event.preventDefault();
    submit();
  }}
>
  <input id="hf-token" type="password" bind:value={token} autocomplete="off" disabled={busy} />
  <button type="submit" class="button-primary" disabled={busy}>Guardar</button>
</form>

<p class="settings-help">
  Los tokens de Hugging Face empiezan por hf_. Se guardan en el llavero del sistema, no en la app.
</p>

{#if error}
  <p class="error-text" role="alert">{error}</p>
{/if}
