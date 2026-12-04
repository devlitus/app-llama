<script lang="ts">
  interface Props {
    url: string;
  }

  const { url }: Props = $props();

  let copied = $state(false);
  let failed = $state(false);

  async function copy(): Promise<void> {
    copied = false;
    failed = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      failed = true;
    }
  }
</script>

<section class="endpoint-box" aria-label="Dirección del servidor">
  <label class="endpoint-label" for="endpoint-url">Endpoint</label>
  <input id="endpoint-url" class="endpoint-url" type="text" readonly size={url.length} value={url} />
  <button type="button" class="button-secondary" onclick={copy}>Copiar</button>
  {#if copied}<span class="endpoint-feedback">Copiado</span>{/if}
  {#if failed}<span class="endpoint-feedback" role="alert">No se pudo copiar</span>{/if}
</section>
