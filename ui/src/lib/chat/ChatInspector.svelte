<script lang="ts">
  import { canChat } from "./state";
  import type { ServerState } from "../server/types";
  import { statusView } from "../server/view-model";

  interface Props {
    serverState: ServerState;
    systemPrompt: string;
    onSystemPromptInput: (text: string) => void;
    onGoRun: () => void;
  }

  const { serverState, systemPrompt, onSystemPromptInput, onGoRun }: Props = $props();

  const view = $derived(statusView(serverState));
</script>

<aside class="chat-inspector" aria-label="Inspector">
  <section>
    <h2 class="inspector-title">Modelo</h2>
    <span class="chat-status chat-status-{view.tone}" role="status">{view.label}</span>
    <p class="empty-state">Sin modelo en marcha</p>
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
