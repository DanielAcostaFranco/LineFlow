<script lang="ts">
  import type { HostQueue } from '#lib/mock-host.svelte.ts';
  import { resolve } from '$app/paths';
  import StatusBadge from './StatusBadge.svelte';
  /** `href` overrides where "Manage queue" goes (the demo uses /demo/host/queues/…). */
  let { queue, href }: { queue: HostQueue; href?: string } = $props();
  const labels = { open: 'Open', paused: 'Paused', closed: 'Closed' };
  let percent = $derived(Math.min(100, Math.round((queue.waitingCount / queue.capacity) * 100)));
</script>

<article aria-labelledby={'queue-' + queue.id} class="flex flex-col rounded-control border border-line bg-white p-5">
  <header class="flex flex-wrap items-start justify-between gap-2">
    <div>
      <h3 id={'queue-' + queue.id} class="font-medium">{queue.name}</h3>
      <p class="text-sm text-muted">Code {queue.id}</p>
    </div>
    <StatusBadge label={labels[queue.status]} />
  </header>
  <p class="mt-4 text-sm"><strong class="text-2xl font-medium tabular-nums">{queue.waitingCount}</strong> / {queue.capacity} waiting</p>
  <div class="mt-2 h-2 rounded-full bg-sage" role="presentation"><div class="h-2 rounded-full bg-action" style={`width:${percent}%`}></div></div>
  <p class="mt-2 text-sm text-muted">{queue.servingCount} being served</p>
  <a href={href ?? resolve('/host/queues/[id]', { id: queue.id })} aria-label={'Manage queue ' + queue.name}
    class="mt-4 inline-flex min-h-11 items-center self-start rounded-control border border-line bg-white px-4 font-medium text-ink">Manage queue</a>
</article>
