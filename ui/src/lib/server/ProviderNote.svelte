<script lang="ts">
  import { errorMessage } from "../errors";
  import { hfOpenModelPage, hfTokenStatus } from "../hf/api";
  import type { ModelProfile, ProviderView } from "./types";
  import { differsFromProvider, providerNote, tokenAccess, type TokenAccess } from "./view-model";

  interface Props {
    provider: ProviderView;
    failed: boolean;
    draft: ModelProfile;
    onApply: () => void;
    onRefresh: () => void;
  }

  const { provider, failed, draft, onApply, onRefresh }: Props = $props();

  let token = $state<TokenAccess>("unknown");
  let openError = $state<string | null>(null);

  // Booleano aparte: otro objeto `provider` con el mismo estado no repite la consulta del token.
  const isRestricted = $derived(!failed && provider.status === "restricted");
  const note = $derived(providerNote(provider, failed, token));
  const canApply = $derived(note.action === "apply" && differsFromProvider(draft, provider.values));

  $effect(() => {
    if (!isRestricted) return;
    let isCurrent = true;
    hfTokenStatus().then(
      (status) => {
        if (isCurrent) token = tokenAccess(status);
      },
      // Sin poder comprobarlo, la nota se queda en el texto neutro, que es cierto en todos los casos.
      () => undefined,
    );
    return () => {
      isCurrent = false;
      token = "unknown";
    };
  });

  async function openModelPage(repo: string): Promise<void> {
    openError = null;
    try {
      await hfOpenModelPage(repo);
    } catch (failure) {
      openError = errorMessage(failure);
    }
  }
</script>

<div class="run-provider-note" aria-live="polite">
  <p>{note.text}</p>
  {#if canApply}
    <button type="button" class="button-secondary" onclick={onApply}>Usar valores del proveedor</button>
  {:else if note.action === "retry"}
    <button type="button" class="button-secondary" onclick={onRefresh}>Reintentar</button>
  {:else if note.action === "open" && provider.repo !== null}
    {@const repo = provider.repo}
    <button type="button" class="button-secondary" onclick={() => void openModelPage(repo)}>
      Abrir en Hugging Face
    </button>
  {/if}
</div>
{#if openError !== null}
  <p role="alert">{openError}</p>
{/if}
