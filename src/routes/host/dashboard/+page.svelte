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
  import { onMount, tick } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import HostQueueCard from '#lib/components/HostQueueCard.svelte';
  import HostShell from '#lib/components/HostShell.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import QueueEditForm from '#lib/components/admin/QueueEditForm.svelte';
  import { AdminApiError, adminRequest, type AdminQueue } from '#lib/client/admin-api.ts';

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

  // ---- Admins: edit in a floating dialog ----
  let editDialog = $state<HTMLDialogElement>();
  let editing = $state<AdminQueue | null>(null);
  let editForm = $state<QueueEditForm>();
  async function openEdit(queue: (typeof data.queues)[number]) {
    notice = ''; problem = '';
    editing = queue as unknown as AdminQueue;
    editDialog?.showModal();
    await tick();
    editForm?.focusFirst();
  }
  function closeEdit() { editDialog?.close(); }

  // ---- Admins: start / pause from the card ----
  let togglingId = $state<string | null>(null);
  async function toggle(queue: (typeof data.queues)[number]) {
    if (togglingId) return;
    togglingId = queue.id; notice = ''; problem = '';
    const opening = queue.status !== 'open';
    try {
      await adminRequest('POST', `/api/queues/${queue.id}/${opening ? 'open' : 'pause'}`);
      await invalidateAll();
      notice = opening ? `${queue.name} started. Customers can join.` : `${queue.name} paused. No new customers can join.`;
    } catch (e) {
      problem = e instanceof AdminApiError ? e.message : 'Couldn’t update the queue. Try again.';
    } finally { togglingId = null; }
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
              onedit={isAdmin ? () => openEdit(queue) : undefined}
              ondelete={isAdmin ? () => askDelete(queue) : undefined}
              ontoggle={isAdmin ? () => toggle(queue) : undefined} toggling={togglingId === queue.id} />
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

<!-- Edit without leaving the page. Closing (Esc, Cancel, Save) unmounts the form so it reopens fresh. -->
<dialog bind:this={editDialog} aria-labelledby="edit-dialog-title" onclose={() => (editing = null)}
  class="m-auto w-[min(32rem,92vw)] rounded-control bg-white p-6 text-ink backdrop:bg-black/40">
  {#if editing}
    <div class="mb-4 flex items-start justify-between gap-3">
      <h2 id="edit-dialog-title" class="text-xl font-semibold">Edit {editing.name}</h2>
      <button type="button" onclick={closeEdit} aria-label="Close" class="-mr-2 -mt-2 inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-sage hover:text-ink">
        <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <QueueEditForm bind:this={editForm} queue={editing} idPrefix="dialog"
      takenNames={data.queues.filter((q) => q.id !== editing?.id).map((q) => q.name)}
      onsaved={(name) => { closeEdit(); notice = `${name} saved.`; }} oncancel={closeEdit} />
  {/if}
</dialog>
