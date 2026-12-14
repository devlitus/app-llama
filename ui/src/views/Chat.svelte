<script lang="ts">
  import { onMount } from "svelte";
  import "../lib/chat/chat.css";
  import ChatInspector from "../lib/chat/ChatInspector.svelte";
  import Composer from "../lib/chat/Composer.svelte";
  import MessageList from "../lib/chat/MessageList.svelte";
  import { canChat } from "../lib/chat/state";
  import { chatStore, type ChatStore } from "../lib/chat/store.svelte";
  import { errorMessage } from "../lib/errors";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import { RunningModel } from "../lib/chat/running-model.svelte";
  import { ServerStore } from "../lib/server/store.svelte";

  interface Props {
    store?: ChatStore;
    onNavigate?: (id: SectionId) => void;
  }

  const { store = chatStore, onNavigate }: Props = $props();

  const server = new ServerStore();
  const runningModel = new RunningModel();

  let error = $state<string | null>(null);

  const ready = $derived(canChat(server.state));

  $effect(() => runningModel.sync(server.state));

  onMount(() => {
    server.start().catch((failure) => (error = errorMessage(failure)));
    return () => server.stop();
  });
</script>

<div class="chat">
  <section class="chat-main" aria-label="Conversación actual">
    <header class="chat-header">
      <h1>{sectionLabel("chat")}</h1>
      {#if store.state.conversation}
        <span class="chat-conversation-title">{store.state.conversation.title}</span>
      {/if}
      <button type="button" class="button-secondary" onclick={() => store.newConversation()}>
        Nueva conversación
      </button>
    </header>

    <MessageList messages={store.state.messages} canRetry={ready} onRetry={() => store.retry()} />

    {#if error !== null}
      <p role="alert" class="error-text chat-alert">{error}</p>
    {/if}

    <Composer
      disabled={!ready}
      generating={store.state.status === "generating"}
      onSend={(text) => store.send(text)}
      onStop={() => store.stop()}
    />
  </section>

  <ChatInspector
    serverState={server.state}
    model={runningModel.info}
    contextUsed={store.state.contextUsed}
    systemPrompt={store.state.systemPrompt}
    temperature={store.state.temperature}
    maxTokens={store.state.maxTokens}
    onSystemPromptInput={(text) => store.setSystemPrompt(text)}
    onGoRun={() => onNavigate?.("run")}
    onTemperature={(value) => store.setTemperature(value)}
    onMaxTokens={(value) => store.setMaxTokens(value)}
    onResetSampling={() => store.resetSampling()}
  />
</div>
