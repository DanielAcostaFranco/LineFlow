<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import { hostRequest } from '#lib/host-api.ts';
  import { businessDate, elapsedLabel } from '#lib/service-timing.ts';
  import type { QueueEntry, QueueRecord } from '#lib/server/queue-domain.ts';
  import type { QueueDailySummary } from '#lib/server/queue-daily-summaries.ts';
  type Detail = { queue: QueueRecord; waiting: QueueEntry[]; called: QueueEntry[]; canAdminister: boolean };
  let detail = $state<Detail | null>(null);
  let summaries = $state<QueueDailySummary[]>([]);
  let loading = $state(true);
  let busy = $state(false);
  let stale = $state(false);
  let problem = $state('');
  let message = $state('');
  let now = $state(Date.now());
  let confirmClose: ConfirmDialog;
  let generation = 0;
  let today = $derived(detail ? businessDate(now, detail.queue.timezone) : '');
  let summary = $derived(summaries.find(s => s.businessDate === today));
  let admissionEnded = $derived(detail?.queue.admissionClosedOn === today);
  let disabled = $derived(busy || stale || loading || detail?.queue.status === 'closed');
  const queueUrl = () => resolve('/api/queues/[queueId]', { queueId: page.params.id! });

  async function load(initial = false) {
    const current = ++generation;
    if (initial) loading = true;
    try {
      const [next, daily] = await Promise.all([
        hostRequest<Detail>(queueUrl()),
        hostRequest<{ summaries: QueueDailySummary[] }>(resolve('/api/queues/[queueId]/daily-summaries', { queueId: page.params.id! }))
      ]);
      if (current !== generation) return;
      if (!Array.isArray(next.called) || !Array.isArray(next.waiting)) throw new Error('You are not assigned to this queue.');
      detail = next; summaries = daily.summaries; stale = false; problem = '';
    } catch (error) {
      if (current !== generation) return;
      stale = true; problem = error instanceof Error ? error.message : 'Could not refresh this queue.';
    } finally { if (current === generation) loading = false; }
  }
  async function action(url: string, label: string, body?: object) {
    if (disabled) return;
    busy = true; message = ''; problem = ''; ++generation;
    try {
      await hostRequest(url, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      message = label;
    } catch (error) { problem = error instanceof Error ? error.message : 'Could not save. Refresh before trying again.'; }
    // A failed request may have committed; reload authoritative state before re-enabling actions.
    const actionError = problem;
    await load();
    if (actionError) problem = actionError;
    busy = false;
  }
  function queueAction(kind: 'open' | 'pause' | 'next' | 'close-admission') {
    return action(`${queueUrl()}/${kind}`, kind === 'close-admission' ? 'Admission closed. Existing tickets are kept.' : 'Queue updated.');
  }
  function entryAction(entry: QueueEntry, kind: 'start' | 'complete' | 'remove') {
    return action(`${resolve('/api/entries/[entryId]', { entryId: entry.id })}/${kind}`, 'Customer updated.', kind === 'remove' ? { reason: 'skipped' } : undefined);
  }
  onMount(() => {
    void load(true);
    const clock = setInterval(() => { now = Date.now(); }, 1000);
    const refresh = setInterval(() => { if (!busy && !document.hidden) void load(); }, 15000);
    return () => { ++generation; clearInterval(clock); clearInterval(refresh); };
  });
</script>
<svelte:head><title>{detail?.queue.name ?? 'Manage queue'} | LineFlow</title></svelte:head>
<a class="inline-flex min-h-11 items-center text-sm underline underline-offset-4" href={resolve('/host/dashboard')}>← Your queues</a>
<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
  <h1 class="min-w-0 break-words text-3xl font-medium tracking-tight">{detail?.queue.name ?? 'Manage queue'}</h1>
  <Button variant="secondary" onclick={() => load(true)} disabled={busy || loading}>Refresh</Button>
</div>
{#if problem}<p role="alert" class="mt-4 rounded-control border border-line bg-white p-4">{problem}</p>{/if}
{#if message}<p role="status" class="mt-3 text-sm">{message}</p>{/if}
{#if loading && !detail}<p role="status" class="mt-6">Loading queue…</p>{/if}
{#if detail}
  <p class="mt-2 text-muted">{admissionEnded ? 'Admission closed for today' : detail.queue.status === 'closed' ? 'Permanently closed' : detail.queue.status === 'open' ? 'Accepting customers' : 'Admission paused'}</p>
  <div class="mt-5 flex flex-wrap gap-2" aria-label="Queue controls">
    <Button disabled={disabled || admissionEnded || detail.queue.status === 'open'} onclick={() => queueAction('open')}>Start</Button>
    <Button variant="secondary" disabled={disabled || detail.queue.status !== 'open'} onclick={() => queueAction('pause')}>Pause</Button>
    <Button variant="secondary" disabled={disabled || admissionEnded} onclick={() => confirmClose.open()}>Close admission</Button>
  </div>
  <section class="mt-6 rounded-control border border-line bg-white p-5" aria-labelledby="estimate">
    <h2 id="estimate" class="text-sm text-muted">Estimated service time</h2>
    <p class="mt-1 text-3xl font-medium tabular-nums">{Math.round(detail.queue.averageServiceMinutes * 10) / 10} <span class="text-base">min</span></p>
    <p class="mt-2 text-sm text-muted">{(summary?.timedServiceCount ?? 0) >= 3 ? 'Based on today’s completed services.' : summary?.estimateSourceDate ? `Using the average from ${summary.estimateSourceDate} until 3 services finish today.` : 'Using the configured estimate until 3 services finish today.'}</p>
  </section>
  <section class="mt-8" aria-labelledby="called">
    <h2 id="called" class="text-xl font-medium">At the counter ({detail.called.length})</h2>
    <div class="mt-4 grid gap-3 sm:grid-cols-2">
      {#each detail.called as entry (entry.id)}
        <article class="min-w-0 rounded-control border border-line bg-white p-5">
          <h3 class="break-words font-medium">{entry.ticketCode} · {entry.customerName}</h3>
          {#if entry.serviceStartedAt}<p class="mt-2 text-sm">Service time <span role="timer" aria-live="off" class="tabular-nums">{elapsedLabel(Date.parse(entry.serviceStartedAt), now)}</span></p>
          {:else}<p class="mt-2 text-sm text-muted">Waiting to start service</p>{/if}
          <div class="mt-4 flex flex-wrap gap-2">
            {#if !entry.serviceStartedAt}<Button disabled={disabled} onclick={() => entryAction(entry, 'start')}>Start serving</Button>
            {:else}<Button disabled={disabled || now <= Date.parse(entry.serviceStartedAt)} onclick={() => entryAction(entry, 'complete')}>Complete</Button>{/if}
            <Button variant="secondary" disabled={disabled} onclick={() => entryAction(entry, 'remove')}>Skip</Button>
          </div>
        </article>
      {:else}<p class="text-muted">No customers at the counter.</p>{/each}
    </div>
  </section>
  <section class="mt-8" aria-labelledby="waiting">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="waiting" class="text-xl font-medium">Waiting ({detail.waiting.length})</h2>
      <Button disabled={disabled || !detail.waiting.length || detail.called.length >= detail.queue.serviceSlots} onclick={() => queueAction('next')}>Call next</Button>
    </div>
    <ol class="mt-4 space-y-2">
      {#each detail.waiting as entry (entry.id)}<li class="break-words rounded-control border border-line bg-white p-4">{entry.ticketCode} · {entry.customerName}</li>
      {:else}<li class="text-muted">Nobody is waiting.</li>{/each}
    </ol>
  </section>
{/if}
<ConfirmDialog bind:this={confirmClose} title="Close admission for today?" message="New customers cannot join until tomorrow. You can keep serving everyone already in line." confirmLabel="Close admission" onconfirm={() => queueAction('close-admission')} />
