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

<section aria-label="Dirección del servidor">
  <label for="endpoint-url">Endpoint</label>
  <input id="endpoint-url" type="text" readonly value={url} />
  <button type="button" onclick={copy}>Copiar</button>
  {#if copied}<span>Copiado</span>{/if}
  {#if failed}<span role="alert">No se pudo copiar</span>{/if}
</section>
