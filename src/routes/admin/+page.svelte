<script lang="ts">
  import { resolve } from '$app/paths';
  import OverviewMetrics from '#lib/components/admin/OverviewMetrics.svelte';
  import type { AdminQueue } from '#lib/client/admin-api.ts';

  let { data } = $props();
  let queues = $derived(data.queues as AdminQueue[]);
</script>

<svelte:head><title>Admin | {data.business.name} | LineFlow</title></svelte:head>

<section aria-labelledby="overview-heading">
  <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Admin workspace</p>
  <h1 id="overview-heading" class="mt-1 text-3xl font-medium tracking-tight">{data.business.name}</h1>
  <p class="mt-1 text-sm text-muted">Organization code <strong class="text-ink tracking-wider">{data.business.publicCode}</strong></p>
  <OverviewMetrics metrics={data.metrics} {queues} />
  {#if queues.length === 0}
    <p class="mt-6 text-sm"><a href={resolve('/admin/queues')} class="underline underline-offset-4">Create your first queue</a> to start seeing activity here.</p>
  {/if}
</section>
