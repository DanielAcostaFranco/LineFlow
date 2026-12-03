<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import HostQueueCard from '#lib/components/HostQueueCard.svelte';
  import HostShell from '#lib/components/HostShell.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import { AdminApiError, adminRequest } from '#lib/client/admin-api.ts';

  let { data } = $props();

  let summary = $derived({
    open: data.queues.filter((q) => q.status === 'open').length,
    waiting: data.queues.reduce((sum, q) => sum + q.waitingCount, 0),
    serving: data.queues.reduce((sum, q) => sum + q.servingCount, 0)
  });

  // ---- Admins: quick delete from the card ----
  let isAdmin = $derived(data.staff.role === 'admin');
  let deleteDialog = $state<ConfirmDialog>();
  let deleting = $state<(typeof data.queues)[number] | null>(null);
  let notice = $state('');
  let problem = $state('');
  function askDelete(queue: (typeof data.queues)[number]) { deleting = queue; deleteDialog?.open(); }
  async function confirmDelete() {
    const queue = deleting;
    if (!queue) return;
    notice = ''; problem = '';
    try {
      await adminRequest('DELETE', `/api/queues/${queue.id}`);
      await invalidateAll();
      notice = `${queue.name} deleted.`;
    } catch (e) {
      problem = e instanceof AdminApiError ? e.message : 'Couldn’t delete the queue. Try again.';
    } finally { deleting = null; }
  }

  // Keep counts fresh while the page is open (customers join from their phones).
  onMount(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') invalidateAll(); }, 10_000);
    return () => clearInterval(timer);
  });
</script>

<svelte:head><title>{data.staff.role === 'admin' ? 'Queues' : 'Host dashboard'} | LineFlow</title></svelte:head>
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
      {#if notice}<p role="status" class="mb-3 rounded-control border border-line bg-sage p-3 text-sm">{notice}</p>{/if}
      <div class="mb-3 empty:hidden"><FormAlert message={problem} /></div>
      {#if data.queues.length === 0}
        <p class="rounded-control border border-dashed border-line bg-white p-6">
          {data.staff.role === 'admin' ? 'No queues yet. Create one from your admin dashboard.' : 'You don’t have any queues yet. Ask your admin to assign one.'}
        </p>
      {:else}
        <div class="grid gap-4 sm:grid-cols-2">
          {#each data.queues as queue (queue.id)}
            <HostQueueCard {queue} showCode={false} href={resolve('/host/queues/[id]', { id: queue.id })}
              editHref={isAdmin ? `${resolve('/admin')}?edit=${queue.id}#queues` : undefined}
              ondelete={isAdmin ? () => askDelete(queue) : undefined} />
          {/each}
        </div>
      {/if}
      {#if data.closedCount > 0}<p class="mt-3 text-sm text-muted">{data.closedCount} closed {data.closedCount === 1 ? 'queue is' : 'queues are'} hidden.</p>{/if}
    </div>
  </section>
</HostShell>

<ConfirmDialog bind:this={deleteDialog} title={`Delete ${deleting?.name ?? 'this queue'}?`}
  message={deleting && deleting.waitingCount + deleting.servingCount > 0
    ? `${deleting.waitingCount + deleting.servingCount} people in line will lose their place. The queue and its history are removed for good.`
    : 'The queue and its history are removed for good. Its link and QR code stop working.'}
  confirmLabel="Delete queue" onconfirm={confirmDelete} />
