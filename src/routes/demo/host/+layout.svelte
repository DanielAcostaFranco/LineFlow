<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { hostSession } from '#lib/mock-host.svelte.ts';
  let { children } = $props();
  $effect(() => {
    if (!hostSession.name) goto(`/demo/login?role=host&redirectTo=${encodeURIComponent(page.url.pathname)}`, { replace: true });
  });
</script>
{#if hostSession.name}{@render children()}{:else}<p role="status">Opening host demo login…</p>{/if}
