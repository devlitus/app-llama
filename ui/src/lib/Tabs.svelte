<script lang="ts">
  import type { Snippet } from "svelte";

  interface Tab {
    id: string;
    label: string;
  }

  interface Props {
    label: string;
    tabs: Tab[];
    selected?: string;
    panel: Snippet<[string]>;
  }

  let { label, tabs, selected = $bindable(tabs[0]?.id ?? ""), panel }: Props = $props();

  const uid = $props.id();
  const tabId = (id: string) => `${uid}-tab-${id}`;
  const panelId = (id: string) => `${uid}-panel-${id}`;

  let tabElements: Record<string, HTMLElement | undefined> = $state({});

  function activate(index: number) {
    const target = tabs[(index + tabs.length) % tabs.length];
    selected = target.id;
    tabElements[target.id]?.focus();
  }

  function onKeydown(event: KeyboardEvent, index: number) {
    const targets: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    activate(targets[event.key]);
  }
</script>

<div class="tabs">
  <div class="tab-list" role="tablist" aria-label={label}>
    {#each tabs as tab, index (tab.id)}
      <button
        type="button"
        role="tab"
        class="tab"
        id={tabId(tab.id)}
        aria-selected={selected === tab.id}
        aria-controls={panelId(tab.id)}
        tabindex={selected === tab.id ? 0 : -1}
        bind:this={tabElements[tab.id]}
        onclick={() => (selected = tab.id)}
        onkeydown={(event) => onKeydown(event, index)}
      >
        {tab.label}
      </button>
    {/each}
  </div>
  {#each tabs as tab (tab.id)}
    <div
      role="tabpanel"
      class="tab-panel"
      id={panelId(tab.id)}
      aria-labelledby={tabId(tab.id)}
      tabindex="0"
      hidden={selected !== tab.id}
    >
      {@render panel(tab.id)}
    </div>
  {/each}
</div>
