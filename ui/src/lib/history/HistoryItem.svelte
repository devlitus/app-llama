<script lang="ts">
  import { tick } from "svelte";
  import type { ChatStore } from "../chat/store.svelte";
  import { errorMessage } from "../errors";
  import type { SectionId } from "../navigation";
  import { formatConversationDate } from "./format";
  import type { HistoryList } from "./list.svelte";

  interface Props {
    id: number;
    list: HistoryList;
    chat: ChatStore;
    timeZone?: string;
    onNavigate: (id: SectionId) => void;
    onOpenFailed: (message: string) => void;
  }

  const { id, list, chat, timeZone, onNavigate, onOpenFailed }: Props = $props();

  const item = $derived(list.conversations.find((conversation) => conversation.id === id));
  const isOpen = $derived(chat.state.conversation?.id === id);

  let menuOpen = $state(false);
  let renaming = $state(false);
  let confirmingDelete = $state(false);
  let draft = $state("");
  let error = $state<string | null>(null);
  let titleInput = $state<HTMLInputElement>();
  let optionsButton = $state<HTMLButtonElement>();

  $effect(() => {
    if (renaming) titleInput?.focus();
  });

  async function open(): Promise<void> {
    try {
      await chat.open(id);
      onNavigate("chat");
    } catch (failure) {
      onOpenFailed(errorMessage(failure));
    }
  }

  function toggleMenu(): void {
    menuOpen = !menuOpen;
    confirmingDelete = false;
  }

  function startRename(): void {
    draft = item?.title ?? "";
    error = null;
    menuOpen = false;
    renaming = true;
  }

  async function stopRename(): Promise<void> {
    renaming = false;
    await tick();
    optionsButton?.focus();
  }

  async function saveRename(): Promise<void> {
    try {
      await list.rename(id, draft);
    } catch (failure) {
      error = errorMessage(failure);
      return;
    }
    const renamed = list.conversations.find((conversation) => conversation.id === id);
    if (renamed) chat.conversationRenamed(renamed);
    await stopRename();
  }

  function onRenameKey(event: KeyboardEvent): void {
    if (event.key === "Enter") void saveRename();
    if (event.key === "Escape") void stopRename();
  }

  async function confirmDelete(): Promise<void> {
    try {
      await list.remove(id);
    } catch (failure) {
      error = errorMessage(failure);
      return;
    }
    chat.conversationDeleted(id);
  }
</script>

{#if item}
  <li class="history-item">
    <div class="history-row">
      {#if renaming}
        <input
          class="history-rename"
          aria-label="Nuevo título"
          bind:this={titleInput}
          bind:value={draft}
          onkeydown={onRenameKey}
        />
      {:else}
        <button
          type="button"
          class="history-open"
          title={item.title}
          aria-current={isOpen ? "true" : undefined}
          onclick={open}
        >
          <span class="history-title">{item.title}</span>
          <span class="history-date">{formatConversationDate(item.updated_at, timeZone)}</span>
        </button>
      {/if}
      <button
        type="button"
        class="history-options"
        aria-label={`Opciones de ${item.title}`}
        aria-expanded={menuOpen}
        bind:this={optionsButton}
        onclick={toggleMenu}
      >
        ⋯
      </button>
    </div>
    {#if menuOpen}
      <div class="history-menu">
        {#if confirmingDelete}
          <button type="button" class="history-danger" onclick={confirmDelete}>Confirmar borrado</button>
          <button type="button" onclick={() => (confirmingDelete = false)}>Cancelar</button>
        {:else}
          <button type="button" onclick={startRename}>Renombrar</button>
          <button type="button" onclick={() => (confirmingDelete = true)}>Borrar</button>
        {/if}
      </div>
    {/if}
    {#if error !== null}
      <p class="error-text" role="alert">{error}</p>
    {/if}
  </li>
{/if}
