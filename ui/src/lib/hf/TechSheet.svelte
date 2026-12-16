<script lang="ts">
  import { onMount } from "svelte";
  import Tabs from "../Tabs.svelte";
  import { errorMessage } from "../errors";
  import { hfModelSheet, hfOpenModelPage } from "./api";
  import {
    blockStatusMessage,
    chatTemplateLabel,
    formatSetting,
    pipelineLabel,
    sourceLabel,
  } from "./sheet-format";
  import type { CardSectionKind, GenerationDefaults, Gated, ProviderSheet, SheetSource, TechSheet } from "./types";
  import { formatParams } from "./view-model";

  interface Props {
    repoId: string;
  }

  let { repoId }: Props = $props();

  const TABS = [
    { id: "training", label: "Entrenamiento" },
    { id: "settings", label: "Ajustes recomendados" },
    { id: "provider", label: "Proveedor" },
  ];
  const SECTION_TITLES: Record<CardSectionKind, string> = {
    description: "Descripción",
    intended_use: "Usos previstos",
    limitations: "Limitaciones",
    training: "Entrenamiento",
  };
  const GATED_LABELS: Record<Gated, string> = {
    Open: "Abierto",
    Auto: "Restringido: se aprueba al aceptar las condiciones",
    Manual: "Restringido: requiere aprobación manual",
  };
  const CONTEXT_SOURCE_LABELS = { gguf_metadata: "metadatos del GGUF", config: "config.json" };
  const SETTING_ROWS: { label: string; key: keyof GenerationDefaults }[] = [
    { label: "Temperatura", key: "temperature" },
    { label: "Top P", key: "top_p" },
    { label: "Top K", key: "top_k" },
    { label: "Min P", key: "min_p" },
    { label: "Penalización por repetición", key: "repetition_penalty" },
    { label: "Máximo de tokens generados", key: "max_new_tokens" },
    { label: "Muestreo", key: "do_sample" },
  ];
  const NO_DATA = "Sin dato";
  const NO_PROVIDER_DATA = "Sin dato del proveedor";
  const MAX_DATASETS = 10;

  let sheet = $state<TechSheet | null>(null);
  let error = $state<string | null>(null);
  let openError = $state<string | null>(null);
  let selected = $state(TABS[0].id);

  const datasets = $derived(sheet?.training.datasets ?? []);
  const hiddenDatasets = $derived(Math.max(0, datasets.length - MAX_DATASETS));

  async function load() {
    error = null;
    try {
      sheet = await hfModelSheet(repoId);
    } catch (failure) {
      error = errorMessage(failure);
    }
  }

  async function openPage(target: string) {
    openError = null;
    try {
      await hfOpenModelPage(target);
    } catch (failure) {
      openError = errorMessage(failure);
    }
  }

  function sourceRepo(data: TechSheet, source: SheetSource): string {
    return source === "base" && data.base_repo !== null ? data.base_repo : repoId;
  }

  function settingValue(values: GenerationDefaults, key: keyof GenerationDefaults): string {
    const value = values[key];
    if (value === null) return NO_PROVIDER_DATA;
    if (typeof value === "boolean") return value ? "Sí" : "No";
    return formatSetting(value);
  }

  function architectureName(data: TechSheet): string {
    const { architecture, gguf_architecture } = data.training;
    return architecture.architectures[0] ?? architecture.model_type ?? gguf_architecture ?? NO_DATA;
  }

  function orNoData(value: number | null): string {
    return value === null ? NO_DATA : formatSetting(value);
  }

  function licenseLabel(provider: ProviderSheet): string {
    if (provider.license === null) return NO_DATA;
    return provider.license_name === null ? provider.license : `${provider.license} (${provider.license_name})`;
  }

  onMount(load);
</script>

{#snippet fact(label: string, value: string)}
  <dt>{label}</dt>
  <dd>{value}</dd>
{/snippet}

{#snippet trainingPanel(data: TechSheet)}
  {@const training = data.training}
  {@const message = blockStatusMessage("training", training.status)}
  {#if message !== null}
    <p>{message}</p>
  {/if}
  {#if training.summary !== null}
    <p>{training.summary}</p>
  {/if}
  {#each training.sections as section (section.kind)}
    <h4>{SECTION_TITLES[section.kind]}</h4>
    <p>{section.text}</p>
  {/each}
  {#if training.summary !== null || training.sections.length > 0}
    <p class="sheet-note">Texto de la ficha del proveedor, en su idioma original</p>
  {/if}
  <dl class="sheet-facts">
    {@render fact("Tarea", pipelineLabel(training.task) ?? NO_DATA)}
    {@render fact("Arquitectura", architectureName(data))}
    {@render fact("Parámetros", formatParams(training.params_total) ?? NO_DATA)}
    {@render fact("Capas", orNoData(training.architecture.num_hidden_layers))}
    {#if training.architecture.num_experts !== null}
      {@render fact("Expertos", formatSetting(training.architecture.num_experts))}
    {/if}
    {@render fact(
      "Contexto",
      training.context_length === null ? NO_DATA : `${formatSetting(training.context_length)} tokens`,
    )}
    {@render fact("Idiomas", training.languages.length > 0 ? training.languages.join(", ") : NO_DATA)}
  </dl>
  {#if datasets.length > 0}
    <h4>Datasets</h4>
    <ul class="sheet-list">
      {#each datasets.slice(0, MAX_DATASETS) as dataset, index (index)}
        <li>{dataset}</li>
      {/each}
      {#if hiddenDatasets > 0}
        <li>y {hiddenDatasets} más</li>
      {/if}
    </ul>
  {/if}
  {#if data.provider.tags.length > 0}
    <h4>Etiquetas</h4>
    <ul class="tags" aria-label="Etiquetas del proveedor">
      {#each data.provider.tags as tag, index (index)}
        <li>{tag}</li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet settingsPanel(data: TechSheet)}
  {@const settings = data.settings}
  {@const message = blockStatusMessage("settings", settings.status)}
  {#if message !== null}
    <p>{message}</p>
  {/if}
  {#if settings.values !== null}
    {@const values = settings.values}
    <table>
      <tbody>
        {#each SETTING_ROWS as row (row.key)}
          <tr>
            <th scope="row">{row.label}</th>
            <td>{settingValue(values, row.key)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="sheet-note">Fuente: generation_config.json de {sourceRepo(data, settings.source)}</p>
  {/if}
  {#if data.training.context_length !== null && data.training.context_source !== null}
    <p>
      Contexto máximo: {formatSetting(data.training.context_length)} tokens ({CONTEXT_SOURCE_LABELS[
        data.training.context_source
      ]})
    </p>
  {/if}
  <p class="sheet-note">
    Los ajustes pueden cambiar según el modo de uso; consulta la ficha del proveedor para los detalles.
  </p>
  <button type="button" class="button-secondary" onclick={() => openPage(sourceRepo(data, settings.source))}>
    Ver la ficha del proveedor
  </button>
{/snippet}

{#snippet providerPanel(data: TechSheet)}
  {@const provider = data.provider}
  {@const message = blockStatusMessage("provider", provider.status)}
  {#if message !== null}
    <p>{message}</p>
  {/if}
  <dl class="sheet-facts">
    {@render fact("Proveedor", provider.provider ?? NO_DATA)}
    {@render fact("Modelo base", data.base_repo ?? NO_DATA)}
    {@render fact("Cuantizado por", data.quantizer ?? NO_DATA)}
    {@render fact("Licencia", licenseLabel(provider))}
    {#if provider.eos_token !== null}
      {@render fact("Token de fin", provider.eos_token)}
    {/if}
    {@render fact("Acceso", GATED_LABELS[provider.gated])}
    {@render fact("Origen de los datos", sourceLabel(provider.source))}
    {@render fact("Plantilla de chat", chatTemplateLabel(provider.chat_template_included))}
  </dl>
  <button type="button" class="button-secondary" onclick={() => openPage(repoId)}>Abrir en Hugging Face</button>
  {#if data.base_repo !== null}
    {@const baseRepo = data.base_repo}
    <button type="button" class="button-secondary" onclick={() => openPage(baseRepo)}>Ficha del modelo base</button>
  {/if}
{/snippet}

{#snippet sheetPanel(data: TechSheet, id: string)}
  {#if id === "training"}
    {@render trainingPanel(data)}
  {:else if id === "settings"}
    {@render settingsPanel(data)}
  {:else}
    {@render providerPanel(data)}
  {/if}
{/snippet}

<section class="tech-sheet" aria-label="Ficha técnica">
  {#if error !== null}
    <p role="alert">{error}</p>
    <button type="button" class="button-secondary" onclick={load}>Reintentar</button>
  {:else if sheet === null}
    <p>Cargando ficha técnica…</p>
  {:else}
    {@const data = sheet}
    <Tabs label="Ficha técnica" tabs={TABS} bind:selected>
      {#snippet panel(id)}
        {@render sheetPanel(data, id)}
      {/snippet}
    </Tabs>
    {#if openError !== null}
      <p role="alert">{openError}</p>
    {/if}
  {/if}
</section>
