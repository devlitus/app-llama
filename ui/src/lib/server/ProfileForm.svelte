<script lang="ts">
  import Field from "./Field.svelte";
  import type { FieldError, FlashAttn, ModelProfile } from "./types";
  import { CHAT_TEMPLATES } from "./view-model";

  interface Props {
    draft: ModelProfile;
    errors: readonly FieldError[];
    busy: boolean;
    onSave: () => void;
  }

  let { draft = $bindable(), errors, busy, onSave }: Props = $props();

  type GpuMode = "Auto" | "All" | "Exact";
  type ThreadsMode = "Auto" | "Exact";

  const FLASH_OPTIONS: { value: FlashAttn; label: string }[] = [
    { value: "Auto", label: "auto" },
    { value: "On", label: "on" },
    { value: "Off", label: "off" },
  ];

  const gpuMode = $derived<GpuMode>(typeof draft.n_gpu_layers === "string" ? draft.n_gpu_layers : "Exact");
  const threadsMode = $derived<ThreadsMode>(draft.threads === null ? "Auto" : "Exact");

  function errorFor(field: string): string | undefined {
    return errors.find((entry) => entry.field === field)?.reason;
  }

  function setGpuMode(mode: GpuMode): void {
    draft.n_gpu_layers = mode === "Exact" ? { Exact: 0 } : mode;
  }

  function setThreadsMode(mode: ThreadsMode): void {
    draft.threads = mode === "Exact" ? 1 : null;
  }

  function setTemplate(name: string): void {
    draft.chat_template = name === "" ? null : name;
  }
</script>

<!-- Sin validación nativa: el step cancelaría el envío de valores válidos; valida validateProfile. -->
<form
  novalidate
  onsubmit={(event) => {
    event.preventDefault();
    onSave();
  }}
>
  <Field name="ctx_size" label="Contexto" error={errorFor("ctx_size")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" bind:value={draft.ctx_size} />
    {/snippet}
  </Field>

  <Field name="n_gpu_layers" label="Capas en GPU" error={errorFor("n_gpu_layers")}>
    {#snippet control(attributes)}
      <select
        {...attributes}
        value={gpuMode}
        onchange={(event) => setGpuMode(event.currentTarget.value as GpuMode)}
      >
        <option value="Auto">auto</option>
        <option value="All">todas</option>
        <option value="Exact">número</option>
      </select>
      {#if typeof draft.n_gpu_layers === "object"}
        <input
          class="profile-number"
          aria-label="Número de capas"
          aria-describedby={attributes["aria-describedby"]}
          aria-invalid={attributes["aria-invalid"]}
          type="number" bind:value={draft.n_gpu_layers.Exact}
        />
      {/if}
    {/snippet}
  </Field>

  <Field name="threads" label="Hilos" error={errorFor("threads")}>
    {#snippet control(attributes)}
      <select
        {...attributes}
        value={threadsMode}
        onchange={(event) => setThreadsMode(event.currentTarget.value as ThreadsMode)}
      >
        <option value="Auto">auto</option>
        <option value="Exact">número</option>
      </select>
      {#if draft.threads !== null}
        <input
          class="profile-number"
          aria-label="Número de hilos"
          aria-describedby={attributes["aria-describedby"]}
          aria-invalid={attributes["aria-invalid"]}
          type="number"
          bind:value={draft.threads}
        />
      {/if}
    {/snippet}
  </Field>

  <Field name="batch_size" label="Lote" error={errorFor("batch_size")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" bind:value={draft.batch_size} />
    {/snippet}
  </Field>

  <Field name="port" label="Puerto" error={errorFor("port")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" bind:value={draft.port} />
    {/snippet}
  </Field>

  <Field name="flash_attn" label="Flash attention" error={errorFor("flash_attn")}>
    {#snippet control(attributes)}
      <select {...attributes} bind:value={draft.flash_attn}>
        {#each FLASH_OPTIONS as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    {/snippet}
  </Field>

  <Field name="chat_template" label="Plantilla" error={errorFor("chat_template")}>
    {#snippet control(attributes)}
      <select
        {...attributes}
        value={draft.chat_template ?? ""}
        onchange={(event) => setTemplate(event.currentTarget.value)}
      >
        <option value="">La del modelo</option>
        {#each CHAT_TEMPLATES as template (template)}
          <option value={template}>{template}</option>
        {/each}
      </select>
    {/snippet}
  </Field>

  <Field name="temperature" label="Temperatura" error={errorFor("temperature")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" step="0.05" bind:value={draft.temperature} />
    {/snippet}
  </Field>

  <Field name="top_p" label="Top-p" error={errorFor("top_p")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" step="0.05" bind:value={draft.top_p} />
    {/snippet}
  </Field>

  <Field name="top_k" label="Top-k" error={errorFor("top_k")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" step="1" bind:value={draft.top_k} />
    {/snippet}
  </Field>

  <Field name="min_p" label="Min-p" error={errorFor("min_p")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" step="0.01" bind:value={draft.min_p} />
    {/snippet}
  </Field>

  <Field name="repeat_penalty" label="Penalización por repetición" error={errorFor("repeat_penalty")}>
    {#snippet control(attributes)}
      <input {...attributes} type="number" step="0.05" bind:value={draft.repeat_penalty} />
    {/snippet}
  </Field>

  <button type="submit" class="button-primary" disabled={busy}>Guardar perfil</button>
</form>
