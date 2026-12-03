<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import HostQueueCard from '#lib/components/HostQueueCard.svelte';
  import HostShell from '#lib/components/HostShell.svelte';
  import {
    fetchHostQueues, hostSession,
    type DashboardMode, type HostQueue
  } from '#lib/mock-host.svelte.ts';


  let mode = $state<DashboardMode>('normal');
  let view = $state<{ state: 'loading' } | { state: 'error' } | { state: 'ready'; queues: HostQueue[] }>({ state: 'loading' });
  let status = $state('');

  async function load() {
    view = { state: 'loading' };
    try { view = { state: 'ready', queues: await fetchHostQueues(mode) }; }
    catch { view = { state: 'error' }; }
  }
  $effect(() => { if (hostSession.name) load(); });

  let queues = $derived(view.state === 'ready' ? view.queues : []);
  let summary = $derived({
    open: queues.filter((q) => q.status === 'open').length,
    waiting: queues.reduce((sum, q) => sum + q.waitingCount, 0),
    serving: queues.reduce((sum, q) => sum + q.servingCount, 0)
  });

  // Demo only: "Sign out" just leaves the demo.
  function signOut() { hostSession.name = null; goto(resolve('/demo')); }
</script>

<svelte:head><title>Host dashboard | LineFlow</title></svelte:head>
{#if hostSession.name}
  <HostShell hostName={hostSession.name} onsignout={signOut}>
    <section id="overview" aria-labelledby="overview-heading">
      <h1 id="overview-heading" class="text-3xl font-medium tracking-tight">Your queues</h1>
      <dl class="mt-5 grid grid-cols-1 gap-3 min-[390px]:grid-cols-3" aria-busy={view.state === 'loading'}>
        {#each [['Open queues', summary.open], ['Waiting', summary.waiting], ['Being served', summary.serving]] as [label, value] (label)}
          <div class="rounded-control border border-line bg-white p-4">
            <dt class="text-sm text-muted">{label}</dt>
            <dd class="text-2xl font-medium tabular-nums">{view.state === 'ready' ? value : '—'}</dd>
          </div>
        {/each}
      </dl>
    </section>

    <section id="queues" aria-labelledby="queues-heading" class="mt-8">
      <h2 id="queues-heading" class="text-xl font-medium">Queues</h2>
      <div aria-live="polite" class="mt-4">
        {#if view.state === 'loading'}
          <p class="rounded-control border border-line bg-white p-6">Loading your queues…</p>
        {:else if view.state === 'error'}
          <div class="rounded-control border border-line bg-white p-6">
            <p>We couldn’t load your queues.</p>
            <Button variant="secondary" class="mt-3" onclick={() => { mode = 'normal'; load(); }}>Try again</Button>
          </div>
        {:else if view.queues.length === 0}
          <p class="rounded-control border border-dashed border-line bg-white p-6">You don’t have any queues yet. Ask your admin to assign one.</p>
        {:else}
          <div class="grid gap-4 sm:grid-cols-2">
            {#each view.queues as queue (queue.id)}
              <HostQueueCard {queue} href={resolve('/demo/host/queues/[id]', { id: queue.id })} />
            {/each}
          </div>
        {/if}
      </div>
      {#if status}<p role="status" class="mt-3 text-sm text-muted">{status}</p>{/if}
    </section>

    <details class="mt-8 rounded-control border border-dashed border-line bg-white p-4 text-sm">
      <summary class="cursor-pointer font-medium">Demo controls (mock data)</summary>
      <label class="mt-3 block">Dashboard data
        <select bind:value={mode} onchange={load} class="mt-1 block min-h-11 w-full rounded-control border border-muted bg-white px-3">
          <option value="normal">Sample queues</option><option value="empty">No queues</option><option value="error">Load error</option>
        </select>
      </label>
    </details>
  </HostShell>
{/if}
