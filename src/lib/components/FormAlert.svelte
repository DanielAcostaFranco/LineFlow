<script lang="ts">
  import type { Snippet } from 'svelte';

  /** Form-level error (not tied to one field). Announced to screen readers when it appears. */
  let { message, children }: { message: string; children?: Snippet } = $props();
</script>

{#if message}
  <p role="alert" class="rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-800">
    {message}
    {@render children?.()}
  </p>
{/if}
