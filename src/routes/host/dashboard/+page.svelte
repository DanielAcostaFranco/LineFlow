<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import HostQueueCard from '#lib/components/HostQueueCard.svelte';
  import HostShell from '#lib/components/HostShell.svelte';

  let { data } = $props();

  let summary = $derived({
    open: data.queues.filter((q) => q.status === 'open').length,
    waiting: data.queues.reduce((sum, q) => sum + q.waitingCount, 0),
    serving: data.queues.reduce((sum, q) => sum + q.servingCount, 0)
  });

  // Keep counts fresh while the page is open (customers join from their phones).
  onMount(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') invalidateAll(); }, 10_000);
    return () => clearInterval(timer);
  });
</script>

<svelte:head><title>{data.staff.role === 'admin' ? 'Run queues' : 'Host dashboard'} | LineFlow</title></svelte:head>
<HostShell hostName={data.staff.name}>
  <section id="overview" aria-labelledby="overview-heading">
    <h1 id="overview-heading" class="text-3xl font-medium tracking-tight">Your queues</h1>
    <dl class="mt-5 grid grid-cols-1 gap-3 min-[390px]:grid-cols-3">
      {#each [['Open queues', summary.open], ['Waiting', summary.waiting], ['Being served', summary.serving]] as [label, value] (label)}
        <div class="rounded-control border border-line bg-white p-4">
          <dt class="text-sm text-muted">{label}</dt>
          <dd class="text-2xl font-medium tabular-nums">{value}</dd>
        </div>
      {/each}
    </dl>
  </section>

  <section id="queues" aria-labelledby="queues-heading" class="mt-8">
    <h2 id="queues-heading" class="text-xl font-medium">Queues</h2>
    <div class="mt-4">
      {#if data.queues.length === 0}
        <p class="rounded-control border border-dashed border-line bg-white p-6">
          {data.staff.role === 'admin' ? 'No queues yet. Create one from your admin dashboard.' : 'You don’t have any queues yet. Ask your admin to assign one.'}
        </p>
      {:else}
        <div class="grid gap-4 sm:grid-cols-2">
          {#each data.queues as queue (queue.id)}
            <HostQueueCard {queue} showCode={false} href={resolve('/host/queues/[id]', { id: queue.id })} />
          {/each}
        </div>
      {/if}
      {#if data.closedCount > 0}<p class="mt-3 text-sm text-muted">{data.closedCount} closed {data.closedCount === 1 ? 'queue is' : 'queues are'} hidden.</p>{/if}
    </div>
  </section>
</HostShell>
