<script lang="ts">
  import type { Snippet } from "svelte";

  export interface ControlAttributes {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": boolean;
  }

  interface Props {
    name: string;
    label: string;
    error: string | undefined;
    control: Snippet<[ControlAttributes]>;
  }

  const { name, label, error, control }: Props = $props();

  const id = $derived(`field-${name}`);
  const errorId = $derived(`${id}-error`);
</script>

<div class="profile-row">
  <label for={id}>{label}</label>
  {@render control({
    id,
    "aria-describedby": error === undefined ? undefined : errorId,
    "aria-invalid": error !== undefined,
  })}
  {#if error !== undefined}<span id={errorId} class="field-error">{error}</span>{/if}
</div>
