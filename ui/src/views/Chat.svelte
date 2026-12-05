<script lang="ts">
  import { onMount } from "svelte";
  import "../lib/chat/chat.css";
  import Composer from "../lib/chat/Composer.svelte";
  import MessageList from "../lib/chat/MessageList.svelte";
  import { canChat } from "../lib/chat/state";
  import { chatStore, type ChatStore } from "../lib/chat/store.svelte";
  import { errorMessage } from "../lib/errors";
  import { sectionLabel } from "../lib/navigation";
  import { ServerStore } from "../lib/server/store.svelte";

  interface Props {
    store?: ChatStore;
  }

  const { store = chatStore }: Props = $props();

  const server = new ServerStore();

  let error = $state<string | null>(null);

  const ready = $derived(canChat(server.state));

  onMount(() => {
    server.start().catch((failure) => (error = errorMessage(failure)));
    return () => server.stop();
  });
</script>

<div class="chat">
  <section class="chat-main" aria-label="Conversación actual">
    <header class="chat-header">
      <h1>{sectionLabel("chat")}</h1>
      <button type="button" class="button-secondary" onclick={() => store.newConversation()}>
        Nueva conversación
      </button>
    </header>

    <details class="system-prompt">
      <summary>Prompt de sistema</summary>
      <textarea
        aria-label="Prompt de sistema"
        rows="3"
        value={store.state.systemPrompt}
        oninput={(event) => store.setSystemPrompt(event.currentTarget.value)}
      ></textarea>
    </details>

    <MessageList messages={store.state.messages} />

    {#if !ready}
      <p>Inicia un modelo en Ejecutar para chatear</p>
    {/if}

    {#if error !== null}
      <p role="alert">{error}</p>
    {/if}

    <Composer
      disabled={!ready}
      generating={store.state.status === "generating"}
      onSend={(text) => store.send(text)}
      onStop={() => store.stop()}
    />
  </section>
</div>
