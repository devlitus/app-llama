<script lang="ts">
  import ProfileForm from "./ProfileForm.svelte";
  import ProviderNote from "./ProviderNote.svelte";
  import type { FieldError, ModelProfile, ProviderView } from "./types";

  interface Props {
    draft: ModelProfile | null;
    /** `null` mientras no hay perfil cargado. */
    provider: ProviderView | null;
    providerFailed: boolean;
    onApplyProvider: () => void;
    onRefreshProvider: () => void;
    modelSelected: boolean;
    errors: readonly FieldError[];
    busy: boolean;
    restartNotice: boolean;
    loadFailed: boolean;
    onSave: () => void;
    onReset: () => void;
    onRetry: () => void;
  }

  let {
    draft = $bindable(),
    modelSelected,
    errors,
    busy,
    restartNotice,
    loadFailed,
    onSave,
    onReset,
    onRetry,
    provider,
    providerFailed,
    onApplyProvider,
    onRefreshProvider,
  }: Props = $props();
</script>

<aside class="run-profile" aria-labelledby="run-profile-title">
  <div class="run-profile-header">
    <h2 id="run-profile-title">Perfil</h2>
    {#if draft !== null}
      <button type="button" class="button-secondary" onclick={onReset} disabled={busy}>Restablecer</button>
    {/if}
  </div>

  {#if !modelSelected}
    <p class="empty-state">Elige un modelo para editar su perfil</p>
  {:else if draft === null && loadFailed}
    <p class="empty-state">No se pudo cargar el perfil</p>
    <button type="button" class="button-secondary" onclick={onRetry}>Reintentar</button>
  {:else if draft === null}
    <p class="empty-state">Cargando perfil…</p>
  {:else}
    <ProfileForm bind:draft {errors} {busy} {onSave} />
    {#if provider !== null}
      <ProviderNote {provider} failed={providerFailed} {draft} onApply={onApplyProvider} onRefresh={onRefreshProvider} />
    {/if}
    {#if restartNotice}
      <p class="run-profile-notice">Los cambios se aplicarán al reiniciar el servidor</p>
    {/if}
  {/if}
</aside>
