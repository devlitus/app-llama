<script lang="ts">
  import { formatMetrics } from "./format";
  import { renderMarkdown } from "./markdown";
  import type { Msg } from "./state";

  interface Props {
    msg: Msg;
    onRetry?: () => void;
    retryDisabled?: boolean;
  }

  const { msg, onRetry, retryDisabled = false }: Props = $props();

  const STATE_LABELS = { stopped: "Detenido", interrupted: "Interrumpido" } as const;

  const LENGTH_LIMIT_LABEL = "Límite de tokens";

  const stateLabel = $derived.by(() => {
    if (msg.state === "stopped" || msg.state === "interrupted") return STATE_LABELS[msg.state];
    if (msg.state === "complete" && msg.finishReason === "length") return LENGTH_LIMIT_LABEL;
    return null;
  });

  const metrics = $derived(
    msg.state === "complete" && msg.timings !== null ? formatMetrics(msg.timings) : null,
  );
</script>

<article class="message message-{msg.role}">
  {#if msg.role === "user"}
    <p class="message-text">{msg.content}</p>
  {:else}
    {#if msg.reasoning !== ""}
      <details class="message-reasoning">
        <summary>Razonamiento</summary>
        <p class="message-text">{msg.reasoning}</p>
      </details>
    {/if}
    <div class="markdown">{@html renderMarkdown(msg.content)}</div>
    {#if stateLabel !== null}
      <div class="message-status">
        <span class="badge message-badge">{stateLabel}</span>
      </div>
    {/if}
    {#if msg.state === "error" || msg.state === "interrupted"}
      <!-- El mensaje puede traer el cuerpo crudo de un error HTTP: texto plano, nunca markdown. -->
      <p class="error-message message-error" role="alert">Error: {msg.error}</p>
      {#if onRetry !== undefined}
        <button type="button" class="button-secondary" disabled={retryDisabled} onclick={onRetry}>
          Reintentar
        </button>
      {/if}
    {/if}
    {#if metrics !== null}
      <p class="message-metrics">{metrics}</p>
    {/if}
  {/if}
</article>
