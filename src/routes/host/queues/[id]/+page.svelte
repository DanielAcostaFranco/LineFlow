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
  import { onMount, tick } from 'svelte';
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import StatusBadge from '#lib/components/StatusBadge.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { elapsedLabel, HostApiError, hostRequest, waitedLabel, type HostEntry, type HostQueueDetail } from '#lib/client/host-api.ts';

  let { data } = $props();

  // The page starts from server data, then refreshes itself (customers join from their phones).
  // svelte-ignore state_referenced_locally
  let detail = $state<HostQueueDetail>(data.detail as HostQueueDetail);
  // Timers use the server's clock so a wrong device clock doesn't skew them.
  // svelte-ignore state_referenced_locally
  let clockOffset = Date.parse(detail.serverTime) - Date.now();
  let now = $state(Date.now() + clockOffset);
  let online = $state(true);
  let busy = $state(false);
  let error = $state('');
  let announcement = $state('');

  const statusLabels = { open: 'Open', paused: 'Paused', closed: 'Closed' };
  let queue = $derived(detail.queue);
  let slotsFull = $derived(detail.called.length >= queue.serviceSlots);

  async function refresh() {
    try {
      const next = await hostRequest<HostQueueDetail>('GET', `/api/queues/${queue.id}`);
      clockOffset = Date.parse(next.serverTime) - Date.now();
      detail = next;
    } catch {
      // Keep showing the last known state; the next tick retries.
    }
  }

  async function act(run: () => Promise<unknown>, done: string) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await run();
      await refresh();
      announcement = done;
    } catch (e) {
      error = e instanceof HostApiError ? e.message : 'Couldn’t save that change. Try again.';
    } finally {
      busy = false;
    }
  }

  const post = (path: string, body?: unknown) => () => hostRequest('POST', path, body);

  onMount(() => {
    const clock = setInterval(() => { now = Date.now() + clockOffset; }, 1000);
    const poll = setInterval(() => { if (document.visibilityState === 'visible' && !busy) refresh(); }, 5000);
    const network = () => { online = navigator.onLine; if (online) refresh(); };
    network();
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
    };
  });

  // ---- Remove (no-show or skip) ----
  let removeDialog = $state<HTMLDialogElement>();
  let removing = $state<HostEntry | null>(null);
  function askRemove(entry: HostEntry) { removing = entry; removeDialog?.showModal(); }
  function remove(reason: 'no_show' | 'skipped') {
    const entry = removing;
    removeDialog?.close();
    if (!entry) return;
    act(post(`/api/entries/${entry.id}/remove`, { reason }),
      `${entry.ticketCode} ${reason === 'no_show' ? 'marked as a no-show' : 'skipped'}.`);
  }

  // ---- Share ----
  let copied = $state(false);
  let canShare = $state(false);
  onMount(() => { canShare = typeof navigator.share === 'function'; });
  async function copyLink() {
    try { await navigator.clipboard.writeText(data.share.url); copied = true; setTimeout(() => (copied = false), 2000); }
    catch { (document.getElementById('share-link') as HTMLInputElement | null)?.select(); }
  }
  async function shareLink() {
    try { await navigator.share({ title: queue.name, text: `Join the line for ${queue.name}`, url: data.share.url }); }
    catch { /* closed the share sheet */ }
  }

  // ---- Close (admins only, permanent) ----
  let closeDialog = $state<ConfirmDialog>();

  // ---- Settings ----
  // svelte-ignore state_referenced_locally
  let capacity = $state(String(detail.queue.capacity));
  // svelte-ignore state_referenced_locally
  let slots = $state(String(detail.queue.serviceSlots));
  // svelte-ignore state_referenced_locally
  let minutes = $state(String(detail.queue.averageServiceMinutes));
  let settingsErrors = $state<{ capacity?: string; slots?: string; minutes?: string }>({});
  let settingsSaved = $state('');

  async function saveSettings(event: SubmitEvent) {
    event.preventDefault();
    settingsSaved = '';
    const c = Number(capacity), s = Number(slots), m = Number(minutes);
    settingsErrors = {
      capacity: /^\d+$/.test(capacity.trim()) && c >= 1 && c <= 1000 ? undefined : 'Use a whole number from 1 to 1000.',
      slots: /^\d+$/.test(slots.trim()) && s >= 1 && s <= 100 ? undefined : 'Use a whole number from 1 to 100.',
      minutes: minutes.trim() !== '' && Number.isFinite(m) && m >= 0 && m <= 600 ? undefined : 'Use minutes from 0 to 600.'
    };
    if (settingsErrors.capacity || settingsErrors.slots || settingsErrors.minutes) {
      await tick();
      document.getElementById(settingsErrors.capacity ? 'capacity' : settingsErrors.slots ? 'slots' : 'minutes')?.focus();
      return;
    }
    await act(() => hostRequest('PATCH', `/api/queues/${queue.id}`, { capacity: c, serviceSlots: s, averageServiceMinutes: m }), 'Settings saved.');
    if (!error) settingsSaved = 'Saved.';
  }
</script>

<svelte:head><title>{queue.name} | LineFlow</title></svelte:head>
<a href={resolve('/host/dashboard')} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">← All queues</a>
<p class="sr-only" role="status" aria-live="polite">{announcement}</p>

<header class="mt-2 flex flex-wrap items-center justify-between gap-3">
  <div class="flex flex-wrap items-center gap-3">
    <h1 class="text-3xl font-medium tracking-tight">{queue.name}</h1>
    <StatusBadge label={statusLabels[queue.status]} />
    {#if queue.visibility === 'private'}<span class="text-sm text-muted">Private</span>{/if}
  </div>
  {#if queue.status !== 'closed'}
    <div class="flex flex-wrap gap-2" role="group" aria-label="Queue status">
      <Button variant={queue.status === 'open' ? 'secondary' : 'primary'} disabled={busy || !online || queue.status === 'open'}
        onclick={() => act(post(`/api/queues/${queue.id}/open`), 'Queue started. Customers can join.')}>Start</Button>
      <Button variant="secondary" disabled={busy || !online || queue.status !== 'open'}
        onclick={() => act(post(`/api/queues/${queue.id}/pause`), 'Queue paused. No new customers can join.')}>Pause</Button>
      {#if detail.canAdminister}
        <Button variant="secondary" disabled={busy || !online} onclick={() => closeDialog?.open()}>Close</Button>
      {/if}
    </div>
  {/if}
</header>
<p class="mt-1 text-sm text-muted">
  {queue.status === 'closed' ? 'This queue is closed for good.'
    : queue.status === 'open' ? 'Accepting new customers.'
    : 'Paused: no new customers can join. People in line keep their place and you can keep calling them.'}
</p>

{#if !online}<p role="alert" class="mt-4 rounded-control border border-line bg-sage p-3">You’re offline. Reconnect to save changes.</p>{/if}
<div class="mt-4"><FormAlert message={error} /></div>

<div class="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
  <section aria-labelledby="service-heading" class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="service-heading" class="text-xl font-medium">At the counter</h2>
      <span class="text-sm text-muted">{detail.called.length} / {queue.serviceSlots} staff busy</span>
    </div>

    {#each detail.called as person (person.id)}
      <article aria-label={'Ticket ' + person.ticketCode} class="rounded-control border-2 border-action bg-white p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-3xl font-medium tabular-nums">{person.ticketCode}</p>
            <p class="mt-1">{person.customerName}</p>
          </div>
          <StatusBadge label={person.serviceStartedAt ? 'Serving' : 'Called'} />
        </div>
        {#if person.serviceStartedAt}
          <p class="mt-5 text-sm text-muted">Time in service</p>
          <p role="timer" aria-live="off" class="mt-1 text-4xl font-medium tabular-nums">{elapsedLabel(person.serviceStartedAt, now)}</p>
        {:else}
          <p class="mt-4 text-sm text-muted">Called {person.calledAt ? waitedLabel(person.calledAt, now) : ''}. Start serving when they arrive.</p>
        {/if}
        <div class="mt-5 flex flex-wrap gap-2">
          {#if person.serviceStartedAt}
            <Button disabled={busy || !online} onclick={() => act(post(`/api/entries/${person.id}/complete`), `${person.ticketCode} completed.`)}>Complete</Button>
          {:else}
            <Button disabled={busy || !online} onclick={() => act(post(`/api/entries/${person.id}/serve`), `Serving ${person.ticketCode}.`)}>Start serving</Button>
          {/if}
          <Button variant="secondary" disabled={busy || !online} onclick={() => askRemove(person)}>No-show / Skip</Button>
        </div>
      </article>
    {:else}
      <p class="rounded-control border border-line bg-white p-5">No one is at the counter.</p>
    {/each}

    <div class="flex flex-wrap items-center gap-3">
      <Button disabled={busy || !online || detail.waiting.length === 0 || slotsFull || queue.status === 'closed'}
        onclick={() => act(post(`/api/queues/${queue.id}/next`), 'Next customer called.')}>Call next</Button>
      <p class="text-sm text-muted">
        {#if detail.waiting.length === 0}No one is waiting.
        {:else if slotsFull}All staff are busy. Complete or remove someone first.
        {:else}{detail.waiting[0].ticketCode} is next.{/if}
      </p>
    </div>

    <section aria-labelledby="waiting-heading" class="rounded-control border border-line bg-white p-5">
      <h2 id="waiting-heading" class="font-medium">Waiting ({detail.waiting.length} / {queue.capacity})</h2>
      <ol class="mt-3 divide-y divide-line">
        {#each detail.waiting as person (person.id)}
          <li class="flex flex-wrap items-center justify-between gap-2 py-3">
            <span class="flex items-center gap-3">
              <span class="w-6 text-sm text-muted tabular-nums">{person.position}</span>
              <strong class="tabular-nums">{person.ticketCode}</strong>
              <span>{person.customerName}</span>
            </span>
            <span class="flex items-center gap-3 text-sm text-muted">
              {waitedLabel(person.joinedAt, now)}
              <button type="button" class="min-h-11 underline underline-offset-4 disabled:opacity-50" disabled={busy || !online}
                onclick={() => askRemove(person)}>Remove<span class="sr-only"> {person.ticketCode}</span></button>
            </span>
          </li>
        {:else}
          <li class="py-3 text-muted">No one is waiting.</li>
        {/each}
      </ol>
    </section>
  </section>

  <aside aria-label="Queue controls" class="space-y-4">
    <section aria-labelledby="share-heading" class="rounded-control border border-line bg-white p-5">
      <h2 id="share-heading" class="font-medium">Share with customers</h2>
      <div class="mx-auto mt-3 w-40 [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label="QR code to join {queue.name}">{@html data.share.qr}</div>
      <label for="share-link" class="mt-3 block text-sm text-muted">Link to join</label>
      <input id="share-link" readonly value={data.share.url} onfocus={(e) => e.currentTarget.select()}
        class="mt-1 block min-h-11 w-full rounded-control border border-muted bg-white px-3 text-sm" />
      <div class="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onclick={copyLink}>{copied ? 'Copied' : 'Copy link'}</Button>
        {#if canShare}<Button variant="secondary" onclick={shareLink}>Share</Button>{/if}
        <a href={resolve('/host/queues/[id]/print', { id: queue.id })} class="inline-flex min-h-11 items-center rounded-control border border-line bg-white px-4 font-medium">Print QR</a>
      </div>
      {#if queue.status !== 'open'}<p class="mt-3 text-sm text-muted">Start the queue so people can join from this link.</p>{/if}
    </section>

    <section aria-labelledby="average-heading" class="rounded-control border border-line bg-white p-5">
      <h2 id="average-heading" class="font-medium">{detail.timing.measured ? 'Average service time' : 'Estimated service time'}</h2>
      <p class="mt-3 text-3xl font-medium tabular-nums">{detail.timing.averageMinutes.toFixed(1)} <span class="text-base text-muted">min / customer</span></p>
      <p class="mt-2 text-sm text-muted">
        {detail.timing.measured
          ? `From the last ${detail.timing.sampleCount} completed services.`
          : `Your estimate until ${5 - detail.timing.sampleCount} more ${5 - detail.timing.sampleCount === 1 ? 'service is' : 'services are'} completed.`}
      </p>
    </section>

    <section aria-labelledby="settings-heading" class="rounded-control border border-line bg-white p-5">
      <h2 id="settings-heading" class="font-medium">Settings</h2>
      <form novalidate class="mt-3 space-y-3" onsubmit={saveSettings}>
        <div><TextField id="capacity" label="Maximum people in line" inputmode="numeric" bind:value={capacity} error={settingsErrors.capacity} oninput={() => (settingsSaved = '')} /></div>
        <div><TextField id="slots" label="Staff serving" hint="How many people help customers at the same time." inputmode="numeric" bind:value={slots} error={settingsErrors.slots} oninput={() => (settingsSaved = '')} /></div>
        <div><TextField id="minutes" label="Estimated minutes each" inputmode="decimal" bind:value={minutes} error={settingsErrors.minutes} oninput={() => (settingsSaved = '')} /></div>
        <div class="flex items-center gap-3">
          <Button type="submit" variant="secondary" disabled={busy || !online || queue.status === 'closed'}>Save settings</Button>
          {#if settingsSaved}<p role="status" class="text-sm text-action">{settingsSaved}</p>{/if}
        </div>
      </form>
    </section>
  </aside>
</div>

<dialog bind:this={removeDialog} aria-labelledby="remove-title" class="m-auto w-[min(26rem,90vw)] rounded-control bg-white p-6 text-ink backdrop:bg-black/40"
  onclose={() => (removing = null)}>
  <h2 id="remove-title" class="text-xl font-semibold">Remove {removing?.ticketCode}?</h2>
  <p class="mt-2 text-muted">{removing?.customerName} leaves the line. Choose why:</p>
  <div class="mt-5 grid gap-2">
    <Button onclick={() => remove('no_show')}>No-show: they didn’t come</Button>
    <Button variant="secondary" onclick={() => remove('skipped')}>Skip: pass their turn</Button>
    <Button variant="secondary" onclick={() => removeDialog?.close()}>Cancel</Button>
  </div>
</dialog>

<ConfirmDialog bind:this={closeDialog} title="Close this queue for good?"
  message="Everyone still in line loses their ticket and the queue can’t be reopened. To stop new joins for today, use Pause instead."
  confirmLabel="Close queue" onconfirm={() => act(post(`/api/queues/${queue.id}/close`), 'Queue closed.')} />
