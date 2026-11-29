<script lang="ts">
  interface Props {
    disabled: boolean;
    generating: boolean;
    onSend: (text: string) => void;
    onStop: () => void;
    onNewConversation: () => void;
  }

  const { disabled, generating, onSend, onStop, onNewConversation }: Props = $props();

  let text = $state("");

  const canSend = $derived(!disabled && !generating && text.trim() !== "");

  function submit(): void {
    if (!canSend) return;
    onSend(text);
    text = "";
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    submit();
  }
</script>

<div class="composer">
  <textarea aria-label="Mensaje" rows="3" {disabled} bind:value={text} onkeydown={onKeydown}></textarea>
  {#if generating}
    <button type="button" onclick={onStop}>Detener</button>
  {:else}
    <button type="button" disabled={!canSend} onclick={submit}>Enviar</button>
  {/if}
  <button type="button" onclick={onNewConversation}>Nueva conversación</button>
</div>
