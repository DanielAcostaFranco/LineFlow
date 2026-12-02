<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { demoSession } from '#lib/demo-session.svelte.ts';
  let { children } = $props();
  $effect(() => {
    if (!demoSession.name) goto(`/demo/login?redirectTo=${encodeURIComponent(page.url.pathname)}`, { replace: true });
  });
</script>
{#if demoSession.name}{@render children()}{:else}<p role="status">Opening demo login…</p>{/if}
