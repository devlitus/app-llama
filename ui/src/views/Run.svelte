<script lang="ts">
  import "../lib/server/run.css";
  import { onMount } from "svelte";
  import { errorMessage } from "../lib/errors";
  import { libraryList } from "../lib/library/api";
  import type { LibraryEntry } from "../lib/library/types";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import { runtimeStatus } from "../lib/runtime/api";
  import type { RuntimeStatus } from "../lib/runtime/types";
  import {
    profileGet,
    profileProviderRefresh,
    profileReset,
    profileSave,
    serverStart,
    serverStop,
  } from "../lib/server/api";
  import LogConsole from "../lib/server/LogConsole.svelte";
  import ProfilePanel from "../lib/server/ProfilePanel.svelte";
  import RunBar from "../lib/server/RunBar.svelte";
  import RunNotices from "../lib/server/RunNotices.svelte";
  import { ServerStore } from "../lib/server/store.svelte";
  import type { FieldError, ModelProfile, ProfileView, ProviderStatus } from "../lib/server/types";
  import {
    applyProviderValues,
    endpointUrl,
    isAccessDenied,
    serverFailureOf,
    shouldAdoptRefreshed,
    statusView,
    suggestedPortFor,
    validateProfile,
  } from "../lib/server/view-model";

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
  // Referencia sin editar del borrador. `raw`: sin proxy propio, así que el de `draft` guarda lo
  // editado sin escribir en este objeto.
  let loaded = $state.raw<ProfileView | null>(null);
  let providerFailed = $state(false);
  let fieldErrors = $state<FieldError[]>([]);
  let restartNotice = $state(false);
  let error = $state<string | null>(null);
  let commandBusy = $state(false);
  let profileBusy = $state(false);
  let profileLoadFailed = $state(false);
  let latestProfileRequest = 0;
  // Aparte de `latestProfileRequest`: «Restablecer» no debe descartar la consulta al proveedor en curso.
  let latestProviderRequest = 0;
  let resetting: Promise<void> = Promise.resolve();

  const view = $derived(statusView(server.state));
  const serverFailure = $derived(serverFailureOf(server.state));
  const runtimeReady = $derived(typeof runtime === "object" && runtime !== null && "Ready" in runtime);
  const runtimeMissing = $derived(runtime !== null && !runtimeReady);
  // `server_start` lee el perfil guardado: no se arranca mientras se está cambiando.
  const canStart = $derived(view.canStart && runtimeReady && modelId !== "" && !commandBusy && !profileBusy);
  const canStop = $derived(view.canStop && !commandBusy);

  function report(failure: unknown): void {
    error = errorMessage(failure);
  }

  // Solo la última petición actualiza el formulario: una respuesta tardía no pisa a la de otro modelo.
  async function loadProfile(load: (id: string) => Promise<ProfileView>): Promise<void> {
    latestProfileRequest += 1;
    const request = latestProfileRequest;
    try {
      const fetched = await load(modelId);
      if (request !== latestProfileRequest) return;
      const isFirstLoad = loaded === null;
      // «pending» solo dice que no hay resultado en caché: lo que ya sepa la consulta vale más.
      const isPending = fetched.provider.status === "pending";
      showProfile({ ...fetched, provider: isPending ? (loaded?.provider ?? fetched.provider) : fetched.provider });
      if (!isPending) providerFailed = false;
      profileLoadFailed = false;
      if (isFirstLoad && isPending) void refreshProvider();
    } catch (failure) {
      if (request !== latestProfileRequest) return;
      profileLoadFailed = true;
      report(failure);
    }
  }

  function showProfile(next: ProfileView): void {
    loaded = next;
    draft = next.profile;
  }

  // Solo cuenta la última consulta: un cambio de modelo o dos «Reintentar» antes de repintar dejan otra en vuelo.
  async function refreshProvider(): Promise<void> {
    if (loaded === null) return;
    latestProviderRequest += 1;
    const request = latestProviderRequest;
    showProviderStatus("pending");
    providerFailed = false;
    try {
      const refreshed = await profileProviderRefresh(modelId);
      // «Restablecer» pudo leer la caché antes que esta consulta: su respuesta no debe pisarla.
      await resetting;
      if (request === latestProviderRequest) applyRefreshed(refreshed);
    } catch (failure) {
      // La nota del proveedor ya explica el fallo: no se repite en los avisos.
      // Si mientras tanto llegó un estado definitivo, el fallo ya no describe lo que se ve.
      if (request !== latestProviderRequest || loaded?.provider.status !== "pending") return;
      // Con el propio repo denegado, la consulta falla en vez de devolver «restricted», y reintentar no sirve.
      if (isAccessDenied(failure)) showProviderStatus("restricted");
      else providerFailed = true;
    }
  }

  function showProviderStatus(status: ProviderStatus): void {
    if (loaded !== null) loaded = { ...loaded, provider: { ...loaded.provider, status } };
  }

  function applyRefreshed(refreshed: ProfileView): void {
    if (loaded === null || draft === null) return;
    // Un guardado en vuelo ya envió el borrador: cambiarlo mostraría valores que no se han guardado.
    if (!profileBusy && shouldAdoptRefreshed(loaded, draft, refreshed)) showProfile(refreshed);
    else loaded = { ...loaded, provider: refreshed.provider };
  }

  function useProviderValues(): void {
    if (draft === null || loaded === null) return;
    draft = applyProviderValues(draft, loaded.provider.values);
  }

  async function selectModel(id: string): Promise<void> {
    if (profileBusy) return;
    modelId = id;
    // El modelo nuevo puede no lanzar consulta: la del anterior se descarta igualmente.
    latestProviderRequest += 1;
    draft = null;
    loaded = null;
    providerFailed = false;
    profileLoadFailed = false;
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
    const invalid = validateProfile(draft);
    if (invalid.length > 0) {
      fieldErrors = invalid;
      restartNotice = false;
      error = null;
      return;
    }
    profileBusy = true;
    restartNotice = false;
    error = null;
    try {
      fieldErrors = await profileSave(modelId, draft);
      restartNotice = fieldErrors.length === 0 && view.canStop;
      if (fieldErrors.length === 0 && loaded !== null) loaded = { ...loaded, saved: true };
    } catch (failure) {
      report(failure);
    } finally {
      profileBusy = false;
    }
  }

  async function retryProfile(): Promise<void> {
    profileLoadFailed = false;
    error = null;
    await loadProfile(profileGet);
  }

  async function reset(): Promise<void> {
    if (profileBusy) return;
    fieldErrors = [];
    restartNotice = false;
    error = null;
    resetting = runReset();
    await resetting;
  }

  async function runReset(): Promise<void> {
    profileBusy = true;
    try {
      await loadProfile(profileReset);
    } finally {
      // Dentro de la promesa: quien espere a `resetting` debe encontrar el perfil ya libre.
      profileBusy = false;
    }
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

<div class="run">
  <RunBar
    title={sectionLabel("run")}
    {models}
    {modelId}
    {view}
    endpoint={view.port === null ? null : endpointUrl(view.port)}
    {canStart}
    {canStop}
    modelLocked={profileBusy}
    onSelectModel={(id) => void selectModel(id)}
    onStart={() => void runCommand(() => serverStart(modelId))}
    onStop={() => void runCommand(serverStop)}
  />

  <RunNotices
    {runtimeMissing}
    failure={serverFailure}
    suggestedPort={suggestedPortFor(serverFailure, draft !== null)}
    {error}
    portBusy={profileBusy}
    onUsePort={(port) => void useSuggestedPort(port)}
    onGoSettings={() => onNavigate?.("settings")}
  />

  <div class="run-body">
    <LogConsole lines={server.lines} dropped={server.dropped} onClear={() => server.clearView()} />

    <ProfilePanel
      bind:draft
      modelSelected={modelId !== ""}
      errors={fieldErrors}
      busy={profileBusy}
      {restartNotice}
      loadFailed={profileLoadFailed}
      onSave={save}
      onReset={reset}
      onRetry={retryProfile}
      provider={loaded?.provider ?? null}
      {providerFailed}
      onApplyProvider={useProviderValues}
      onRefreshProvider={() => void refreshProvider()}
    />
  </div>
</div>
