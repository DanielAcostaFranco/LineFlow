<script lang="ts">
  import { hostSession } from '#lib/mock-host.svelte.ts';

  let { children } = $props();
  // Demo: no login. The sample host screens read this name.
  hostSession.name = 'Demo host';
</script>

{@render children()}
