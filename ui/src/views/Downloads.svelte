<script lang="ts">
  import { onMount } from "svelte";
  import FailureNotice from "../lib/downloads/FailureNotice.svelte";
  import FocusedDownload from "../lib/downloads/FocusedDownload.svelte";
  import QueueItem from "../lib/downloads/QueueItem.svelte";
  import { DownloadsStore } from "../lib/downloads/store.svelte";
  import { finishedDetail, partitionUnits, upcomingHeading } from "../lib/downloads/view-model";
  import { errorMessage } from "../lib/errors";
  import { sectionLabel, type SectionId } from "../lib/navigation";
  import "../lib/downloads/downloads.css";

  interface Props {
    onNavigate?: (id: SectionId) => void;
  }

  let { onNavigate }: Props = $props();

  const store = new DownloadsStore();
  let error = $state<string | null>(null);
  let clearing = $state(false);

  const groups = $derived(partitionUnits(store.units));

  onMount(() => {
    store.start().catch((failure) => (error = errorMessage(failure)));
    return () => store.stop();
  });

  async function remove(id: number): Promise<void> {
    try {
      await store.remove(id);
    } catch (failure) {
      error = errorMessage(failure);
    }
  }

  // Secuencial y sin abortar: una petición fallida no deja las demás sin quitar.
  async function clearFinished(): Promise<void> {
    if (clearing) return;
    const ids = groups.finished.map((unit) => unit.id);
    clearing = true;
    let firstFailure: string | null = null;
    for (const id of ids) {
      try {
        await store.remove(id);
      } catch (failure) {
        firstFailure ??= errorMessage(failure);
      }
    }
    clearing = false;
    if (firstFailure !== null) error = firstFailure;
  }
</script>

<div class="downloads">
  <h1>{sectionLabel("downloads")}</h1>

  {#if error !== null}
    <p class="error-text" role="alert">{error}</p>
  {/if}

  {#if store.units.length === 0}
    <p class="empty-state">No hay descargas</p>
  {:else}
    {#if groups.failed.length > 0}
      <section class="downloads-failures" aria-label="Descargas con error">
        {#each groups.failed as unit (unit.id)}
          <FailureNotice {unit} onRemove={remove} />
        {/each}
      </section>
    {/if}

    <div class="downloads-layout">
      <section class="downloads-focus" aria-label="Descarga en curso">
        {#if groups.focus}
          {#key groups.focus.id}
            <FocusedDownload unit={groups.focus} />
          {/key}
        {:else}
          <p class="empty-state">Ninguna descarga en curso</p>
        {/if}
      </section>

      <div class="downloads-aside">
        <section class="downloads-panel" aria-labelledby="downloads-upcoming">
          <h2 id="downloads-upcoming">{upcomingHeading(groups.upcoming.length)}</h2>
          {#if groups.upcoming.length === 0}
            <p class="empty-state">Nada en cola</p>
          {:else}
            <ul class="queue-list">
              {#each groups.upcoming as unit (unit.id)}
                <QueueItem {unit} />
              {/each}
            </ul>
          {/if}
        </section>

        <section class="downloads-panel" aria-labelledby="downloads-finished">
          <div class="finished-header">
            <h2 id="downloads-finished">Terminadas</h2>
            {#if groups.finished.length > 0}
              <button
                type="button"
                class="button-secondary"
                disabled={clearing}
                onclick={clearFinished}>Limpiar</button
              >
            {/if}
          </div>
          {#if groups.finished.length === 0}
            <p class="empty-state">Aún no hay descargas terminadas</p>
          {:else}
            <ul class="finished-list">
              {#each groups.finished as unit (unit.id)}
                <li class="finished-item">
                  <svg
                    class="finished-icon finished-{unit.state === 'Completed' ? 'done' : 'cancelled'}"
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    {#if unit.state === "Completed"}
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    {:else}
                      <path d="M6 6l12 12M18 6L6 18" />
                    {/if}
                  </svg>
                  <div class="queue-info">
                    <strong>{unit.display_name}</strong>
                    <span class="status-muted">{finishedDetail(unit)}</span>
                  </div>
                  {#if unit.state === "Completed"}
                    <button
                      type="button"
                      class="link-button"
                      aria-label="Abrir {unit.display_name} en la Biblioteca"
                      onclick={() => onNavigate?.("library")}>Abrir</button
                    >
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      </div>
    </div>
  {/if}
</div>
