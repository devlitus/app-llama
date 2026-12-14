<script lang="ts">
  import type { Component } from "svelte";
  import { INITIAL_SECTION, SECTIONS, type SectionId } from "./lib/navigation";
  import { chatStore } from "./lib/chat/store.svelte";
  import NavChat from "./lib/history/NavChat.svelte";
  import { historyList } from "./lib/history/list.svelte";
  import Downloads from "./views/Downloads.svelte";
  import Chat from "./views/Chat.svelte";
  import Explore from "./views/Explore.svelte";
  import Library from "./views/Library.svelte";
  import Run from "./views/Run.svelte";
  import Settings from "./views/Settings.svelte";

  interface ViewProps {
    onNavigate?: (id: SectionId) => void;
  }

  // Las vistas sin props ignoran `onNavigate`; el cast evita declararlo en cada una.
  const VIEWS: Record<SectionId, Component<ViewProps> | Component<Record<string, never>>> = {
    explore: Explore,
    downloads: Downloads,
    library: Library,
    run: Run,
    chat: Chat,
    settings: Settings,
  };

  let active = $state<SectionId>(INITIAL_SECTION);
  // Vive aquí para que el desplegable sobreviva a los cambios de sección.
  let chatExpanded = $state(false);
  const ActiveView = $derived(VIEWS[active] as Component<ViewProps>);
</script>

<div class="shell">
  <nav aria-label="Secciones">
    {#each SECTIONS as section (section.id)}
      {#if section.id === "chat"}
        <NavChat
          list={historyList}
          chat={chatStore}
          active={active === "chat"}
          bind:expanded={chatExpanded}
          onNavigate={(id) => (active = id)}
        />
      {:else}
        <button
          type="button"
          class="nav-section"
          aria-current={active === section.id ? "page" : undefined}
          onclick={() => (active = section.id)}
        >
          {section.label}
        </button>
      {/if}
    {/each}
  </nav>
  <main>
    <ActiveView onNavigate={(id: SectionId) => (active = id)} />
  </main>
</div>
