<script lang="ts">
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

<header class="mt-2 flex flex-wrap items-center gap-3">
  <h1 class="text-3xl font-medium tracking-tight">{queue.name}</h1>
  <StatusBadge label={statusLabels[queue.status]} />
  {#if queue.visibility === 'private'}<span class="text-sm text-muted">Private</span>{/if}
</header>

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
    <section aria-labelledby="status-heading" class="rounded-control border border-line bg-white p-5">
      <h2 id="status-heading" class="font-medium">Queue status</h2>
      {#if queue.status === 'closed'}
        <p class="mt-3 text-sm text-muted">This queue is closed for good.</p>
      {:else}
        <div class="mt-3 flex flex-wrap gap-2">
          <Button variant={queue.status === 'open' ? 'secondary' : 'primary'} disabled={busy || !online || queue.status === 'open'}
            onclick={() => act(post(`/api/queues/${queue.id}/open`), 'Queue started. Customers can join.')}>Start</Button>
          <Button variant="secondary" disabled={busy || !online || queue.status !== 'open'}
            onclick={() => act(post(`/api/queues/${queue.id}/pause`), 'Queue paused. No new customers can join.')}>Pause</Button>
          {#if detail.canAdminister}
            <Button variant="secondary" disabled={busy || !online} onclick={() => closeDialog?.open()}>Close</Button>
          {/if}
        </div>
        <p class="mt-3 text-sm text-muted">
          {queue.status === 'open' ? 'Accepting new customers.' : 'Paused: no new customers can join. People in line keep their place and you can keep calling them.'}
        </p>
      {/if}
    </section>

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
