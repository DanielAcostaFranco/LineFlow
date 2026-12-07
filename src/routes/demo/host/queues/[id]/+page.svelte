<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import TextField from '#lib/components/TextField.svelte';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import ShareQueueButton from '#lib/components/ShareQueueButton.svelte';
  import StatusBadge from '#lib/components/StatusBadge.svelte';
  import { fetchQueueDetail, changeHostQueue, refreshHostDetail, hostSession, type QueueDetail } from '#lib/mock-host.svelte.ts';
  import type { HostAction } from '#lib/mock-host-timing.ts';
  import { MIN_SAMPLES, businessDate, elapsedLabel, freezeCutoff, roundMinutes, serviceAverage } from '#lib/service-timing.ts';

  let detail = $state<QueueDetail | null>(null);
  let loading = $state(true);
  let loadError = $state('');
  let error = $state('');
  let announcement = $state('');
  let busy = $state(false);
  let capacity = $state('');
  let now = $state(Date.now());
  let online = $state(true);
  let failNextSave = $state(false);
  let retryAction = $state<HostAction | null>(null);
  let closeDialog: ConfirmDialog;
  let skipDialog: ConfirmDialog;
  let skipTicket = $state('');

  let average = $derived(detail ? serviceAverage(detail.timing.samples, detail.timing.initialMinutes) : null);
  let schedule = $derived(detail && average ? detail.timing.day ?? freezeCutoff(now, detail.timing.timeZone, detail.timing.closingTime, average.minutes) : null);
  let admissionEnded = $derived(detail && schedule ? now >= schedule.cutoffAt || detail.timing.closedForDay === businessDate(now, detail.timing.timeZone) : true);
  const labels = { open: 'Open', paused: 'Paused', closed: 'Closed to new joins' };
  function time(value: number) { return new Intl.DateTimeFormat('en-US', { timeZone: detail?.timing.timeZone, hour: 'numeric', minute: '2-digit' }).format(value); }

  async function load(fail = false) {
    loading = true; loadError = '';
    try { detail = await fetchQueueDetail(page.params.id ?? '', fail); if (detail) capacity = String(detail.queue.capacity); }
    catch (e) { loadError = e instanceof Error ? e.message : 'Couldn’t load this queue.'; }
    finally { loading = false; }
  }
  $effect(() => { if (hostSession.name) load(); });
  onMount(() => {
    const update = () => {
      now = Date.now(); online = navigator.onLine;
      if (detail) {
        const before = detail.queue.status;
        detail = refreshHostDetail(detail);
        if (before !== 'closed' && detail.queue.status === 'closed') announcement = 'Admission has closed. Keep serving customers already in line.';
      }
    };
    update();
    const timer = setInterval(update, 1000);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { clearInterval(timer); window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  });
  async function act(action: HostAction) {
    if (!detail || busy) return;
    busy = true; error = ''; retryAction = action;
    try {
      detail = await changeHostQueue(detail.queue.id, action, failNextSave);
      announcement = action.type === 'capacity' ? 'Capacity saved.' : action.type === 'complete' ? 'Service completed. Average updated.' : action.type === 'serve' ? 'Service timer started.' : action.type === 'call' ? 'Customer called. Start serving when they arrive.' : action.type === 'skip' ? 'Customer skipped. Average unchanged.' : `Queue ${labels[detail.queue.status].toLowerCase()}. Existing tickets are preserved.`;
      retryAction = null;
    } catch (e) { error = e instanceof Error ? e.message : 'Couldn’t save this change.'; }
    finally { busy = false; failNextSave = false; }
  }
</script>

<svelte:head><title>Manage queue | LineFlow</title></svelte:head>
<a href={resolve('/demo/host')} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">← All queues</a>
<p class="sr-only" role="status">{announcement}</p>
{#if loading}
  <p class="mt-4 rounded-control border border-line bg-white p-6" aria-busy="true">Loading queue…</p>
{:else if loadError}
  <div class="mt-4 rounded-control border border-line bg-white p-6"><h1 class="text-xl font-medium">Couldn’t load this queue</h1><p class="mt-2">{loadError}</p><Button class="mt-4" onclick={() => load()}>Try again</Button></div>
{:else if !detail}
  <h1 class="mt-4 text-2xl font-medium">Queue not found</h1>
{:else}
  <header class="mt-2 flex flex-wrap items-center gap-3">
    <h1 class="text-3xl font-medium tracking-tight">{detail.queue.name}</h1>
    <StatusBadge label={labels[detail.queue.status]} />
    <span class="text-sm text-muted">Code {detail.queue.id}</span>
  </header>
  {#if !online}<p role="alert" class="mt-4 rounded-control border border-line bg-sage p-3">You’re offline. Timers continue; reconnect to save changes.</p>{/if}
  {#if error}<div role="alert" class="mt-4 rounded-control border border-red-200 bg-red-50 p-3 text-red-800">{error}
    {#if retryAction}<Button variant="secondary" class="mt-2" disabled={busy || !online} onclick={() => retryAction?.type === 'closed' ? closeDialog.open() : retryAction && act(retryAction)}>Retry</Button>{/if}
  </div>{/if}

  <div class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
    <section aria-labelledby="service-heading" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="service-heading" class="text-xl font-medium">At the counter</h2>
        <span class="text-sm text-muted">{detail.timing.active.length} / {detail.timing.slots} slots occupied</span>
      </div>
      {#each detail.timing.active as person (person.number)}
        <article aria-label={'Service ' + person.number} class="rounded-control border-2 border-action bg-white p-5">
          <div class="flex flex-wrap items-center justify-between gap-3"><div><p class="text-3xl font-medium tabular-nums">{person.number}</p><p class="mt-1">{person.name}</p></div>
            <StatusBadge label={person.startedAt === undefined ? 'Called' : 'Serving'} />
          </div>
          {#if person.startedAt !== undefined}
            <p class="mt-5 text-sm text-muted">Time in service</p>
            <p role="timer" aria-label={'Service duration for ' + person.number} aria-live="off" class="mt-1 text-4xl font-medium tabular-nums">{elapsedLabel(person.startedAt, now)}</p>
          {:else}<p class="mt-4 text-sm text-muted">Start the timer when the customer arrives.</p>{/if}
          <div class="mt-5 flex flex-wrap gap-2">
            {#if person.startedAt === undefined}<Button disabled={busy || !online} onclick={() => act({ type: 'serve', ticket: person.number })}>Start serving</Button>
            {:else}<Button disabled={busy || !online || now <= person.startedAt} onclick={() => act({ type: 'complete', ticket: person.number })}>Complete</Button>{/if}
            <Button variant="secondary" disabled={busy || !online} onclick={() => { skipTicket = person.number; skipDialog.open(); }}>Skip</Button>
          </div>
        </article>
      {:else}<p class="rounded-control border border-line bg-white p-5">No one is being served.</p>{/each}
      <Button disabled={busy || !online || detail.timing.waiting.length === 0 || detail.timing.active.length >= detail.timing.slots} onclick={() => act({ type: 'call' })}>Call next</Button>
      <p class="text-sm text-muted">Customers already in line can be served even after admission closes.</p>
      <div class="rounded-control border border-line bg-white p-5">
        <h2 class="font-medium">Waiting ({detail.timing.waiting.length} / {detail.queue.capacity})</h2>
        <ol class="mt-3 divide-y divide-line">
          {#each detail.timing.waiting as person (person.number)}<li class="flex flex-wrap justify-between gap-2 py-3"><strong class="tabular-nums">{person.number}</strong><span>{person.name}</span></li>
          {:else}<li class="py-3 text-muted">No one is waiting.</li>{/each}
        </ol>
      </div>
    </section>
    <aside aria-label="Queue controls and timing" class="space-y-4">
      <section class="rounded-control border border-line bg-white p-5" aria-labelledby="status-heading">
        <h2 id="status-heading" class="font-medium">Queue admission</h2>
        <div class="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy || !online || detail.queue.status === 'open' || admissionEnded} onclick={() => act({ type: 'open' })}>Start</Button>
          <Button variant="secondary" disabled={busy || !online || detail.queue.status !== 'open'} onclick={() => act({ type: 'paused' })}>Pause</Button>
          <Button variant="secondary" disabled={busy || !online || detail.queue.status === 'closed'} onclick={() => closeDialog.open()}>Close</Button>
        </div>
        <p class="mt-3 text-sm text-muted">{admissionEnded ? 'Admission has ended for today.' : detail.queue.status === 'paused' ? 'New joins are paused. Resume with Start.' : detail.queue.status === 'closed' ? 'Start when you’re ready to accept customers.' : 'Accepting new customers.'}</p>
      </section>
      {#if average && schedule}
        <section class="rounded-control border border-line bg-white p-5" aria-labelledby="average-heading">
          <h2 id="average-heading" class="font-medium">{average.measured ? 'Measured average' : 'Initial estimate'}</h2>
          <p class="mt-3 text-3xl font-medium tabular-nums">{roundMinutes(average.minutes)} <span class="text-base text-muted">min / customer</span></p>
          <p class="mt-2 text-sm text-muted">{average.count} completed services{average.measured ? ' · latest 20' : ` · ${MIN_SAMPLES} needed for a measured average`}.</p>
          <p class="mt-2 text-sm text-muted">{average.measured ? 'Calculated from service start and completion.' : 'Starting estimate configured by your admin.'}</p>
        </section>
        <section class="rounded-control border border-line bg-sage p-5" aria-labelledby="cutoff-heading">
          <h2 id="cutoff-heading" class="font-medium">{detail.timing.day ? 'Today’s cutoff' : 'Cutoff preview'}</h2>
          <p class="mt-3 text-3xl font-medium tabular-nums">{time(schedule.cutoffAt)}</p>
          <p class="mt-2 text-sm">Business closes {time(schedule.closesAt)}</p>
          <p class="mt-1 text-sm text-muted">{detail.timing.timeZone}</p>
          <p class="mt-3 text-sm text-muted">{roundMinutes(schedule.averageMinutes)} minutes before closing. Fixed when the queue starts; updated averages apply next day.</p>
          <p class="mt-3 text-sm text-muted">This cutoff does not account for the existing line.</p>
        </section>
      {/if}
      <section class="rounded-control border border-line bg-white p-5" aria-labelledby="capacity-heading">
        <h2 id="capacity-heading" class="font-medium">Capacity</h2>
        <form class="mt-3 space-y-3" onsubmit={(event) => { event.preventDefault(); act({ type: 'capacity', value: Number(capacity) }); }}>
          <TextField id="capacity" label="Maximum people waiting" inputmode="numeric" bind:value={capacity} />
          <Button type="submit" variant="secondary" disabled={busy || !online}>Save capacity</Button>
        </form>
      </section>
      <section class="rounded-control border border-line bg-white p-5" aria-labelledby="share-heading"><h2 id="share-heading" class="font-medium">Share</h2><div class="mt-3 flex flex-wrap gap-2"><ShareQueueButton queueId={detail.queue.id} queueName={detail.queue.name} joinPath="/demo/join" /></div></section>
      <details class="rounded-control border border-dashed border-line bg-white p-4 text-sm">
        <summary class="cursor-pointer font-medium">Demo controls (mock data)</summary>
        <p class="mt-3 text-muted">Saved in this tab for refresh recovery. No backend changes.</p>
        <label class="mt-3 flex min-h-11 items-center gap-2"><input type="checkbox" bind:checked={failNextSave} class="size-4" /> Make the next save fail</label>
        <Button variant="secondary" class="mt-3" onclick={() => load(true)}>Simulate load error</Button>
      </details>
    </aside>
  </div>
{/if}
<ConfirmDialog bind:this={closeDialog} title="Close admission for today?" message="No new customers can join today. Everyone already in line keeps their ticket and can still be served." confirmLabel="Close queue" onconfirm={() => act({ type: 'closed' })} />
<ConfirmDialog bind:this={skipDialog} title="Skip this person?" message="They will lose their turn. This service will not count toward the average." confirmLabel="Skip" onconfirm={() => act({ type: 'skip', ticket: skipTicket })} />
