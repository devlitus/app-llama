<script lang="ts">
  import MessageBubble from "./MessageBubble.svelte";
  import type { Msg } from "./state";

  interface Props {
    messages: Msg[];
  }

  const { messages }: Props = $props();

  let container = $state<HTMLDivElement>();

  // Los enlaces del modelo no navegan: se intercepta el clic en el contenedor, sin handlers en el div.
  $effect(() => {
    const element = container;
    if (element === undefined) return;
    const blockLinks = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest("a") !== null) {
        event.preventDefault();
      }
    };
    element.addEventListener("click", blockLinks);
    return () => element.removeEventListener("click", blockLinks);
  });

  // Cada delta sustituye `messages`: el efecto se repite y mantiene la vista al final.
  $effect(() => {
    void messages;
    if (container !== undefined) container.scrollTop = container.scrollHeight;
  });
</script>

<div class="message-list" role="log" aria-label="Conversación" bind:this={container}>
  {#each messages as msg (msg.id)}
    <MessageBubble {msg} />
  {/each}
</div>
