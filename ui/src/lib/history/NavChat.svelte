<script lang="ts">
  import { onMount } from "svelte";
  import type { ChatStore } from "../chat/store.svelte";
  import type { SectionId } from "../navigation";
  import HistoryItem from "./HistoryItem.svelte";
  import type { HistoryList } from "./list.svelte";
  import "./nav-history.css";

  interface Props {
    list: HistoryList;
    chat: ChatStore;
    active: boolean;
    timeZone?: string;
    onNavigate: (id: SectionId) => void;
    expanded?: boolean;
  }

  let { list, chat, active, timeZone, onNavigate, expanded = $bindable(false) }: Props = $props();

  let openError = $state<string | null>(null);

  const unavailable = $derived(list.availability?.available === false);
  const recovered = $derived(list.availability?.recovered === true);
  const isEmpty = $derived(
    list.status === "idle" && list.availability?.available === true && list.conversations.length === 0,
  );

  onMount(() => {
    void list.refresh();
  });

  function showChat(): void {
    onNavigate("chat");
    expanded = true;
    void chat.openDefault();
  }

  function navigateAfterOpen(id: SectionId): void {
    openError = null;
    onNavigate(id);
  }

  function failOpen(message: string): void {
    openError = message;
    void list.refresh();
  }
</script>

<div class="nav-chat">
  <div class="nav-chat-row">
    <button type="button" class="nav-section" aria-current={active ? "page" : undefined} onclick={showChat}>
      Chat
    </button>
    <button
      type="button"
      class="nav-chat-toggle"
      aria-expanded={expanded}
      aria-controls="nav-conversations"
      aria-label={expanded ? "Ocultar conversaciones" : "Mostrar conversaciones"}
      onclick={() => (expanded = !expanded)}
    >
      <span aria-hidden="true">{expanded ? "▲" : "▼"}</span>
    </button>
  </div>
  {#if expanded}
    <div id="nav-conversations">
      {#if unavailable}
        <p class="nav-history-notice" role="status">
          Historial no disponible: las conversaciones no se guardarán.
        </p>
      {/if}
      {#if recovered}
        <p class="nav-history-notice" role="status">
          El historial estaba dañado: se guardó una copia (history.db.bak) y se empezó uno nuevo.
        </p>
      {/if}
      {#if list.status === "loading"}
        <p role="status">Cargando…</p>
      {/if}
      {#if list.status === "error"}
        <p class="error-text" role="alert">{list.error}</p>
        <button type="button" class="button-secondary" onclick={() => void list.refresh()}>Reintentar</button>
      {/if}
      {#if openError !== null}
        <p class="error-text" role="alert">{openError}</p>
      {/if}
      {#if isEmpty}
        <p class="nav-history-empty">Sin conversaciones guardadas</p>
      {/if}
      <ul class="nav-conversations" aria-label="Conversaciones">
        {#each list.conversations as conversation (conversation.id)}
          <HistoryItem
            id={conversation.id}
            {list}
            {chat}
            {timeZone}
            onNavigate={navigateAfterOpen}
            onOpenFailed={failOpen}
          />
        {/each}
      </ul>
    </div>
  {/if}
</div>
