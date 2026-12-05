<script lang="ts">
  import { contextView } from "./format";
  import { canChat } from "./state";
  import type { RunningServerInfo, ServerState } from "../server/types";
  import { statusView } from "../server/view-model";

  interface Props {
    serverState: ServerState;
    model: RunningServerInfo | null;
    contextUsed: number | null;
    systemPrompt: string;
    onSystemPromptInput: (text: string) => void;
    onGoRun: () => void;
  }

  const { serverState, model, contextUsed, systemPrompt, onSystemPromptInput, onGoRun }: Props = $props();

  const view = $derived(statusView(serverState));
  const context = $derived(contextView(contextUsed, model?.ctx_size ?? null));
</script>

<aside class="chat-inspector" aria-label="Inspector">
  <section>
    <h2 class="inspector-title">Modelo</h2>
    <span class="chat-status chat-status-{view.tone}" role="status">{view.label}</span>
    {#if model !== null}
      <span class="chat-model-file">{model.model_file}</span>
    {:else}
      <p class="empty-state">Sin modelo en marcha</p>
    {/if}
    {#if !canChat(serverState)}
      <button type="button" class="link-button" onclick={onGoRun}>Iniciar en Ejecutar</button>
    {/if}
  </section>

  <section>
    <h2 class="inspector-title">Contexto</h2>
    <div class="context-row">
      <span>{context.text}</span>
      {#if context.percent !== null}
        <span class="context-percent">{context.percentLabel}</span>
      {/if}
    </div>
    {#if context.percent !== null}
      <progress
        class="context-bar"
        class:context-bar-warn={context.warn}
        aria-label="Contexto usado"
        max={context.max}
        value={context.value}
      ></progress>
    {/if}
  </section>

  <section>
    <label class="inspector-title" for="chat-system-prompt">Prompt de sistema</label>
    <textarea
      id="chat-system-prompt"
      rows="5"
      value={systemPrompt}
      oninput={(event) => onSystemPromptInput(event.currentTarget.value)}
    ></textarea>
  </section>
</aside>
