<script lang="ts">
  import "../lib/server/run.css";
  import { onMount } from "svelte";
  import { errorMessage } from "../lib/errors";
  import { libraryList } from "../lib/library/api";
  import type { LibraryEntry } from "../lib/library/types";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import { runtimeStatus } from "../lib/runtime/api";
  import type { RuntimeStatus } from "../lib/runtime/types";
  import { profileGet, profileReset, profileSave, serverStart, serverStop } from "../lib/server/api";
  import EndpointBox from "../lib/server/EndpointBox.svelte";
  import LogConsole from "../lib/server/LogConsole.svelte";
  import ProfileForm from "../lib/server/ProfileForm.svelte";
  import { ServerStore } from "../lib/server/store.svelte";
  import type { FieldError, ModelProfile } from "../lib/server/types";
  import { endpointUrl, statusView } from "../lib/server/view-model";

  interface Props {
    onNavigate?: (id: SectionId) => void;
  }

  const { onNavigate }: Props = $props();

  // Códigos de `StartError` que el supervisor publica como estado Error antes de devolverlos
  // (crates/core/src/server/supervisor.rs: `ensure_port_is_free` y `fail_spawn`).
  const STATE_REFLECTED_START_ERRORS: readonly string[] = ["PortBusy", "BinaryNotFound", "SpawnFailed"];

  const server = new ServerStore();

  let models = $state<LibraryEntry[]>([]);
  let runtime = $state<RuntimeStatus | null>(null);
  let modelId = $state("");
  let draft = $state<ModelProfile | null>(null);
  let fieldErrors = $state<FieldError[]>([]);
  let restartNotice = $state(false);
  let error = $state<string | null>(null);
  let commandBusy = $state(false);
  let profileBusy = $state(false);
  let latestProfileRequest = 0;

  const view = $derived(statusView(server.state));
  const serverFailure = $derived(
    typeof server.state === "object" && "Error" in server.state ? server.state.Error : null,
  );
  const runtimeReady = $derived(typeof runtime === "object" && runtime !== null && "Ready" in runtime);
  const runtimeMissing = $derived(runtime !== null && !runtimeReady);
  const canStart = $derived(view.canStart && runtimeReady && modelId !== "" && !commandBusy);
  const canStop = $derived(view.canStop && !commandBusy);

  function report(failure: unknown): void {
    error = errorMessage(failure);
  }

  // Solo la última petición actualiza el formulario: una respuesta tardía no pisa a la de otro modelo.
  async function loadProfile(load: (id: string) => Promise<ModelProfile>): Promise<void> {
    latestProfileRequest += 1;
    const request = latestProfileRequest;
    try {
      const profile = await load(modelId);
      if (request === latestProfileRequest) draft = profile;
    } catch (failure) {
      if (request === latestProfileRequest) report(failure);
    }
  }

  async function selectModel(id: string): Promise<void> {
    modelId = id;
    draft = null;
    fieldErrors = [];
    restartNotice = false;
    error = null;
    if (id === "") {
      latestProfileRequest += 1;
      return;
    }
    await loadProfile(profileGet);
  }

  async function save(): Promise<void> {
    if (draft === null || profileBusy) return;
    profileBusy = true;
    restartNotice = false;
    error = null;
    try {
      fieldErrors = await profileSave(modelId, draft);
      restartNotice = fieldErrors.length === 0 && view.canStop;
    } catch (failure) {
      report(failure);
    } finally {
      profileBusy = false;
    }
  }

  async function reset(): Promise<void> {
    if (profileBusy) return;
    fieldErrors = [];
    restartNotice = false;
    error = null;
    await loadProfile(profileReset);
  }

  // El estado Error ya muestra estos fallos de `server_start`: no se duplica el mensaje.
  // El resto falla antes del supervisor y no toca el estado.
  function isReflectedInState(failure: unknown): boolean {
    return (
      typeof failure === "object" &&
      failure !== null &&
      "code" in failure &&
      typeof failure.code === "string" &&
      STATE_REFLECTED_START_ERRORS.includes(failure.code)
    );
  }

  async function runCommand(command: () => Promise<void>): Promise<void> {
    if (commandBusy) return;
    commandBusy = true;
    error = null;
    try {
      await command();
    } catch (failure) {
      if (!isReflectedInState(failure)) report(failure);
    } finally {
      commandBusy = false;
    }
  }

  async function useSuggestedPort(port: number): Promise<void> {
    if (draft === null || profileBusy) return;
    draft.port = port;
    await save();
  }

  onMount(() => {
    server.start().catch(report);
    runtimeStatus()
      .then((status) => (runtime = status))
      .catch(report);
    libraryList()
      .then((list) => (models = list.filter((entry) => entry.status === "Ready")))
      .catch(report);

    return () => server.stop();
  });
</script>

<h1>{sectionLabel("run")}</h1>

<section aria-label="Selección de modelo">
  <label for="run-model">Modelo</label>
  <select id="run-model" value={modelId} onchange={(event) => void selectModel(event.currentTarget.value)}>
    <option value="">Elige un modelo</option>
    {#each models as entry (entry.id)}
      <option value={entry.id}>{entry.display_name}</option>
    {/each}
  </select>
</section>

{#if draft !== null}
  <ProfileForm bind:draft errors={fieldErrors} busy={profileBusy} onSave={save} onReset={reset} />
  {#if restartNotice}
    <p>Los cambios se aplicarán al reiniciar el servidor</p>
  {/if}
{/if}

<section aria-label="Servidor">
  <span class="badge badge-{view.tone}">{view.label}</span>
  <button type="button" disabled={!canStart} onclick={() => void runCommand(() => serverStart(modelId))}>
    Iniciar
  </button>
  <button type="button" disabled={!canStop} onclick={() => void runCommand(serverStop)}>Parar</button>
</section>

{#if runtimeMissing}
  <p>
    No hay un runtime de llama.cpp listo.
    <button type="button" onclick={() => onNavigate?.("settings")}>Ir a Ajustes</button>
  </p>
{/if}

{#if serverFailure !== null}
  <div role="alert">
    <p class="error-message">{serverFailure.message}</p>
    <!-- Sin perfil cargado no hay nada que guardar: el botón no se ofrece. -->
    {#if serverFailure.kind === "PortBusy" && serverFailure.suggested_port !== null && draft !== null}
      {@const suggested = serverFailure.suggested_port}
      <button type="button" disabled={profileBusy} onclick={() => void useSuggestedPort(suggested)}>
        Usar puerto {suggested}
      </button>
    {/if}
  </div>
{/if}

{#if error !== null}
  <p role="alert">{error}</p>
{/if}

{#if view.port !== null}
  <EndpointBox url={endpointUrl(view.port)} />
{/if}

<LogConsole lines={server.lines} dropped={server.dropped} onClear={() => server.clearView()} />
