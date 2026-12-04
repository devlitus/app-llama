<script lang="ts">
  import type { ServerFailure } from "./view-model";

  interface Props {
    runtimeMissing: boolean;
    failure: ServerFailure | null;
    suggestedPort: number | null;
    error: string | null;
    portBusy: boolean;
    onUsePort: (port: number) => void;
    onGoSettings: () => void;
  }

  const { runtimeMissing, failure, suggestedPort, error, portBusy, onUsePort, onGoSettings }: Props = $props();
</script>

{#if failure !== null}
  <div class="run-alert" role="alert">
    <p class="error-message">{failure.message}</p>
    {#if suggestedPort !== null}
      <button type="button" class="button-secondary" disabled={portBusy} onclick={() => onUsePort(suggestedPort)}>
        Usar puerto {suggestedPort}
      </button>
    {/if}
  </div>
{/if}

{#if error !== null}
  <p class="run-alert" role="alert">{error}</p>
{/if}

{#if runtimeMissing}
  <p class="run-notice">
    No hay un runtime de llama.cpp listo.
    <button type="button" class="link-button" onclick={onGoSettings}>Ir a Ajustes</button>
  </p>
{/if}
