<script lang="ts">
  import { onMount } from "svelte";
  import FailureNotice from "../lib/downloads/FailureNotice.svelte";
  import FocusedDownload from "../lib/downloads/FocusedDownload.svelte";
  import QueueItem from "../lib/downloads/QueueItem.svelte";
  import { DownloadsStore } from "../lib/downloads/store.svelte";
  import { partitionUnits, upcomingHeading } from "../lib/downloads/view-model";
  import { errorMessage } from "../lib/errors";
  import { sectionLabel } from "../lib/navigation";
  import "../lib/downloads/downloads.css";

  const store = new DownloadsStore();
  let error = $state<string | null>(null);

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
      </div>
    </div>
  {/if}
</div>
