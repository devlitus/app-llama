<script lang="ts">
  interface Props {
    disabled: boolean;
    generating: boolean;
    onSend: (text: string) => void;
    onStop: () => void;
  }

  const { disabled, generating, onSend, onStop }: Props = $props();

  let text = $state("");

  const canSend = $derived(!disabled && !generating && text.trim() !== "");

  function submit(): void {
    if (!canSend) return;
    onSend(text);
    text = "";
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  }
</script>

<div class="composer">
  <label class="visually-hidden" for="chat-message">Mensaje</label>
  <textarea
    id="chat-message"
    rows="3"
    placeholder="Escribe un mensaje…"
    {disabled}
    bind:value={text}
    onkeydown={onKeydown}
  ></textarea>
  {#if generating}
    <button type="button" class="chat-send button-secondary" aria-label="Detener" onclick={onStop}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="2" />
      </svg>
    </button>
  {:else}
    <button type="button" class="chat-send button-primary" aria-label="Enviar" disabled={!canSend} onclick={submit}>
      <svg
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
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  {/if}
</div>
