<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import { hostRequest } from '#lib/host-api.ts';
  import type { QueueRecord } from '#lib/server/queue-domain.ts';
  let queues = $state<(QueueRecord & { waitingCount: number; calledCount: number })[]>([]);
  let loading = $state(true);
  let problem = $state('');
  async function load() {
    loading = true; problem = '';
    try { queues = (await hostRequest<{ queues: typeof queues }>(resolve('/api/queues'))).queues; }
    catch (error) { problem = error instanceof Error ? error.message : 'Could not load queues.'; }
    finally { loading = false; }
  }
  onMount(load);
</script>
<svelte:head><title>Your queues | LineFlow</title></svelte:head>
<div class="flex flex-wrap items-center justify-between gap-3">
  <h1 class="text-3xl font-medium tracking-tight">Your queues</h1>
  <Button variant="secondary" onclick={load} disabled={loading}>Refresh</Button>
</div>
{#if problem}<p role="alert" class="mt-4 rounded-control border border-line bg-white p-4">{problem}</p>{/if}
<section class="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Assigned queues" aria-busy={loading}>
  {#if loading}<p role="status">Loading queues…</p>
  {:else if !queues.length && !problem}<p>No assigned queues yet. Ask your admin to assign one.</p>
  {:else}
    {#each queues as queue (queue.id)}
      <article class="min-w-0 rounded-control border border-line bg-white p-5">
        <h2 class="break-words text-xl font-medium">{queue.name}</h2>
        <p class="mt-2 text-sm capitalize text-muted">{queue.status}</p>
        <p class="mt-3">{queue.waitingCount} waiting · {queue.calledCount} called</p>
        <p class="mt-2 text-sm text-muted">Estimated service: {Math.round(queue.averageServiceMinutes * 10) / 10} min</p>
        <a class="mt-4 inline-flex min-h-11 items-center rounded-control bg-action px-4 py-2 font-medium text-white" href={resolve('/host/queues/[id]', { id: queue.id })}>Manage queue</a>
      </article>
    {/each}
  {/if}
</section>
