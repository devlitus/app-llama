<script lang="ts">
  import { onMount } from "svelte";
  import { getAppInfo } from "../lib/api";
  import { sectionLabel } from "../lib/navigation";
  import ModelsDirPicker from "../lib/library/ModelsDirPicker.svelte";
  import TokenSettings from "../lib/hf/TokenSettings.svelte";
  import RuntimeSettings from "../lib/runtime/RuntimeSettings.svelte";
  import type { RuntimeStatus } from "../lib/runtime/types";
  import type { TokenStatus } from "../lib/hf/types";
  import StatusDot from "../lib/settings/StatusDot.svelte";
  import {
    INITIAL_SETTINGS_SECTION,
    SETTINGS_SECTIONS,
    runtimeDot,
    tokenDot,
    type SettingsSectionId,
    type StatusDot as StatusDotState,
  } from "../lib/settings/view-model";
  import "../lib/settings/settings.css";

  let active = $state<SettingsSectionId>(INITIAL_SETTINGS_SECTION);
  let runtimeStatus = $state<RuntimeStatus | null>(null);
  let tokenStatus = $state<TokenStatus | null>(null);
  let versionText = $state("Versión …");

  const dots = $derived<Partial<Record<SettingsSectionId, StatusDotState>>>({
    runtime: runtimeDot(runtimeStatus),
    huggingface: tokenDot(tokenStatus),
  });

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
        {@const dot = dots[section.id]}
        <button
          type="button"
          aria-current={active === section.id ? "page" : undefined}
          aria-describedby={dot ? `settings-${section.id}-state` : undefined}
          onclick={() => (active = section.id)}
        >
          {section.label}
          {#if dot}
            <StatusDot tone={dot.tone} />
          {/if}
        </button>
      {/each}
      {#each SETTINGS_SECTIONS as section (section.id)}
        {@const dot = dots[section.id]}
        {#if dot}
          <span class="visually-hidden" id="settings-{section.id}-state">{dot.label}</span>
        {/if}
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
          <RuntimeSettings onStatusChange={(status) => (runtimeStatus = status)} />
        {:else if section.id === "huggingface"}
          <TokenSettings onStatusChange={(status) => (tokenStatus = status)} />
        {:else if section.id === "storage"}
          <ModelsDirPicker />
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
