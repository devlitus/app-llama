<script lang="ts">
  import type { ModelProfile, ProviderView } from "./types";
  import { differsFromProvider, providerNote } from "./view-model";

  interface Props {
    provider: ProviderView;
    failed: boolean;
    draft: ModelProfile;
    onApply: () => void;
    onRefresh: () => void;
  }

  const { provider, failed, draft, onApply, onRefresh }: Props = $props();

  const note = $derived(providerNote(provider, failed));
  const canApply = $derived(note.action === "apply" && differsFromProvider(draft, provider.values));
</script>

<div class="run-provider-note" aria-live="polite">
  <p>{note.text}</p>
  {#if canApply}
    <button type="button" class="button-secondary" onclick={onApply}>Usar valores del proveedor</button>
  {:else if note.action === "retry"}
    <button type="button" class="button-secondary" onclick={onRefresh}>
      {failed ? "Reintentar" : "Volver a consultar"}
    </button>
  {/if}
</div>
