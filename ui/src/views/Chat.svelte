<script lang="ts">
  import { onMount } from "svelte";
  import "../lib/chat/chat.css";
  import ChatInspector from "../lib/chat/ChatInspector.svelte";
  import Composer from "../lib/chat/Composer.svelte";
  import MessageList from "../lib/chat/MessageList.svelte";
  import { canChat } from "../lib/chat/state";
  import { chatStore, type ChatStore } from "../lib/chat/store.svelte";
  import { errorMessage } from "../lib/errors";
  import { historyList, type HistoryList } from "../lib/history/list.svelte";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import { RunningModel } from "../lib/chat/running-model.svelte";
  import { ServerStore } from "../lib/server/store.svelte";

  interface Props {
    store?: ChatStore;
    history?: HistoryList;
    onNavigate?: (id: SectionId) => void;
  }

  const { store = chatStore, history = historyList, onNavigate }: Props = $props();

  const server = new ServerStore();
  const runningModel = new RunningModel();

  let error = $state<string | null>(null);
  let serverKnown = $state(false);

  const ready = $derived(canChat(server.state));
  const historyUnavailable = $derived(history.availability?.available === false);
  const conversationModel = $derived(store.state.conversation?.modelFile ?? null);
  const serverLoadsModel = $derived(
    typeof server.state === "object" && ("Starting" in server.state || "Ready" in server.state),
  );
  // Sin estado conocido, o con el modelo aún por consultar, no se puede afirmar que difiera.
  const modelComparable = $derived(serverKnown && (!serverLoadsModel || runningModel.info !== null));
  const modelDiffers = $derived(
    modelComparable &&
      conversationModel !== null &&
      conversationModel !== runningModel.info?.model_file,
  );

  $effect(() => runningModel.sync(server.state));

  onMount(() => {
    server
      .start()
      .then(() => (serverKnown = true))
      .catch((failure) => (error = errorMessage(failure)));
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

    {#if historyUnavailable}
      <p role="status" class="chat-history-unavailable">
        El historial no está disponible: las conversaciones no se guardarán.
      </p>
    {/if}
    {#if store.saveWarning !== null}
      <p role="alert" class="chat-save-warning">
        No se pudo guardar esta conversación en el historial: {store.saveWarning}. Puedes seguir
        chateando, pero no se guardará.
      </p>
    {/if}
    {#if modelDiffers}
      <p role="status" class="chat-model-notice">
        Esta conversación usó {conversationModel}. Las respuestas nuevas usarán el modelo en marcha.
      </p>
    {/if}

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
