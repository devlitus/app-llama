<script lang="ts">
  import { onMount } from "svelte";
  import { getAppInfo } from "../lib/api";
  import { sectionLabel } from "../lib/navigation";
  import TokenSettings from "../lib/hf/TokenSettings.svelte";
  import RuntimeSettings from "../lib/runtime/RuntimeSettings.svelte";
  import {
    INITIAL_SETTINGS_SECTION,
    SETTINGS_SECTIONS,
    type SettingsSectionId,
  } from "../lib/settings/view-model";
  import "../lib/settings/settings.css";

  let active = $state<SettingsSectionId>(INITIAL_SETTINGS_SECTION);
  let versionText = $state("Versión …");

  onMount(() => {
    getAppInfo().then(
      (info) => (versionText = `Versión ${info.version}`),
      () => (versionText = "Versión no disponible"),
    );
  });
</script>

<div class="settings">
  <div class="settings-sidebar">
    <h1>{sectionLabel("settings")}</h1>
    <nav class="settings-nav" aria-label="Apartados de Ajustes">
      {#each SETTINGS_SECTIONS as section (section.id)}
        <button
          type="button"
          aria-current={active === section.id ? "page" : undefined}
          onclick={() => (active = section.id)}
        >
          {section.label}
        </button>
      {/each}
    </nav>
  </div>
  <div class="settings-panel">
    {#each SETTINGS_SECTIONS as section (section.id)}
      <section
        class="settings-section"
        aria-labelledby="settings-{section.id}-title"
        hidden={active !== section.id}
      >
        <header class="settings-section-header">
          <h2 id="settings-{section.id}-title">{section.label}</h2>
          <p class="settings-section-description">{section.description}</p>
        </header>
        {#if section.id === "runtime"}
          <RuntimeSettings />
        {:else if section.id === "huggingface"}
          <TokenSettings />
        {:else if section.id === "about"}
          <p class="settings-about-title"><span>app-llama</span> · <span>{versionText}</span></p>
          <p class="settings-help">
            Descarga modelos GGUF de Hugging Face y los ejecuta en tu equipo con llama.cpp.
          </p>
        {/if}
      </section>
    {/each}
  </div>
</div>
