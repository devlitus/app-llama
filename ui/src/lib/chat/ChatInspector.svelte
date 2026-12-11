<script lang="ts">
  import {
    contextView,
    formatTemperature,
    maxTokensFromSlider,
    maxTokensLabel,
    sliderFromMaxTokens,
    temperatureLabel,
  } from "./format";
  import { canChat } from "./state";
  import type { RunningServerInfo, ServerState } from "../server/types";
  import { statusView } from "../server/view-model";

  interface Props {
    serverState: ServerState;
    model: RunningServerInfo | null;
    contextUsed: number | null;
    systemPrompt: string;
    temperature: number | null;
    maxTokens: number | null;
    onSystemPromptInput: (text: string) => void;
    onGoRun: () => void;
    onTemperature: (value: number) => void;
    onMaxTokens: (value: number | null) => void;
    onResetSampling: () => void;
  }

  const {
    serverState,
    model,
    contextUsed,
    systemPrompt,
    temperature,
    maxTokens,
    onSystemPromptInput,
    onGoRun,
    onTemperature,
    onMaxTokens,
    onResetSampling,
  }: Props = $props();

  const DEFAULT_PROFILE_TEMPERATURE = 0.8;

  const view = $derived(statusView(serverState));
  const context = $derived(contextView(contextUsed, model?.ctx_size ?? null));
  const profileTemperature = $derived(model?.temperature ?? null);
  const temperatureSlider = $derived(temperature ?? profileTemperature ?? DEFAULT_PROFILE_TEMPERATURE);
  const hasSamplingOverride = $derived(temperature !== null || maxTokens !== null);
</script>

<aside class="chat-inspector" aria-label="Inspector">
  <section>
    <h2 class="inspector-title">Modelo</h2>
    <span class="chat-status chat-status-{view.tone}" role="status">{view.label}</span>
    {#if model !== null}
      <span class="chat-model-file">{model.model_file}</span>
    {:else}
      <p class="empty-state">Sin modelo en marcha</p>
    {/if}
    {#if !canChat(serverState)}
      <button type="button" class="link-button" onclick={onGoRun}>Iniciar en Ejecutar</button>
    {/if}
  </section>

  <section>
    <h2 class="inspector-title">Contexto</h2>
    <div class="context-row">
      <span>{context.text}</span>
      {#if context.percent !== null}
        <span class="context-percent">{context.percentLabel}</span>
      {/if}
    </div>
    {#if context.percent !== null}
      <progress
        class="context-bar"
        class:context-bar-warn={context.warn}
        aria-label="Contexto usado"
        max={context.max}
        value={context.value}
      ></progress>
    {/if}
  </section>

  <section>
    <label class="inspector-title" for="chat-system-prompt">Prompt de sistema</label>
    <textarea
      id="chat-system-prompt"
      rows="5"
      value={systemPrompt}
      oninput={(event) => onSystemPromptInput(event.currentTarget.value)}
    ></textarea>
  </section>

  <section>
    <h2 class="inspector-title">Muestreo</h2>
    <label class="sampling-control">
      <span class="sampling-label">
        <span id="sampling-temperature-label">Temperatura</span>
        <span class="sampling-value">{temperatureLabel(temperature, profileTemperature)}</span>
      </span>
      <input
        type="range"
        min="0"
        max="2"
        step="0.05"
        value={temperatureSlider}
        aria-labelledby="sampling-temperature-label"
        aria-valuetext={formatTemperature(temperatureSlider)}
        oninput={(event) => onTemperature(event.currentTarget.valueAsNumber)}
      />
    </label>
    <label class="sampling-control">
      <span class="sampling-label">
        <span id="sampling-max-tokens-label">Máx. tokens</span>
        <span class="sampling-value">{maxTokensLabel(maxTokens)}</span>
      </span>
      <input
        type="range"
        min="64"
        max="4160"
        step="64"
        value={sliderFromMaxTokens(maxTokens)}
        aria-labelledby="sampling-max-tokens-label"
        aria-valuetext={maxTokensLabel(maxTokens)}
        oninput={(event) => onMaxTokens(maxTokensFromSlider(event.currentTarget.valueAsNumber))}
      />
    </label>
    {#if hasSamplingOverride}
      <button type="button" class="link-button" onclick={onResetSampling}>Restablecer</button>
    {/if}
  </section>
</aside>
