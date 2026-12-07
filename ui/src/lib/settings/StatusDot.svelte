<script lang="ts">
  import type { StatusTone } from "./view-model";

  let { tone }: { tone: StatusTone } = $props();
</script>

<span class="settings-dot settings-dot-{tone}" aria-hidden="true"></span>
