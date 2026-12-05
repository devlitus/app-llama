<script lang="ts">
  import { canChat } from "./state";
  import type { RunningServerInfo, ServerState } from "../server/types";
  import { statusView } from "../server/view-model";

  interface Props {
    serverState: ServerState;
    model: RunningServerInfo | null;
    systemPrompt: string;
    onSystemPromptInput: (text: string) => void;
    onGoRun: () => void;
  }

  const { serverState, model, systemPrompt, onSystemPromptInput, onGoRun }: Props = $props();

  const view = $derived(statusView(serverState));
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
    <label class="inspector-title" for="chat-system-prompt">Prompt de sistema</label>
    <textarea
      id="chat-system-prompt"
      rows="5"
      value={systemPrompt}
      oninput={(event) => onSystemPromptInput(event.currentTarget.value)}
    ></textarea>
  </section>
</aside>
