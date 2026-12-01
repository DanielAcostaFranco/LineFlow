<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import ShareQueueButton from '#lib/components/ShareQueueButton.svelte';
  import StatusBadge from '#lib/components/StatusBadge.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import {
    fetchQueueDetail, hostSession, saveHostQueue, validateSettings,
    type HostQueueStatus, type QueueDetail
  } from '#lib/mock-host.svelte.ts';

  // Mock session only, same as the dashboard.
  $effect(() => { if (!hostSession.name) goto(resolve('/host/login')); });

  let view = $state<{ state: 'loading' } | { state: 'error' } | { state: 'missing' } | { state: 'ready'; detail: QueueDetail }>({ state: 'loading' });
  let announcement = $state('');

  async function load(fail = false) {
    view = { state: 'loading' };
    try {
      const detail = await fetchQueueDetail(page.params.id ?? '', fail);
      view = detail ? { state: 'ready', detail } : { state: 'missing' };
      if (detail) { capacity = String(detail.queue.capacity); avgMinutes = String(detail.queue.avgServiceMinutes); }
    } catch { view = { state: 'error' }; }
  }
  $effect(() => { if (hostSession.name) load(); });

  const labels = { open: 'Open', paused: 'Paused', closed: 'Closed' };

  // ---- Line controls: local state only ----
  function callNext() {
    if (view.state !== 'ready') return;
    const d = view.detail;
    const [next, ...rest] = d.waiting;
    if (!next || d.nowServing) return;
    view.detail = { ...d, nowServing: next, waiting: rest, queue: { ...d.queue, waitingCount: rest.length, servingCount: 1 } };
    announcement = `Now serving ${next.number}, ${next.name}.`;
  }
  function finishCurrent(result: 'completed' | 'skipped') {
    if (view.state !== 'ready' || !view.detail.nowServing) return;
    const done = view.detail.nowServing;
    view.detail = { ...view.detail, nowServing: null, queue: { ...view.detail.queue, servingCount: 0 } };
    announcement = `${done.number} ${result}. ${view.detail.waiting.length ? 'Call the next person when ready.' : 'No one is waiting.'}`;
  }

  // ---- Status: open / pause / close (close asks first) ----
  let statusSaving = $state(false);
  let statusError = $state('');
  let closeDialog = $state<ConfirmDialog>();
  let skipDialog = $state<ConfirmDialog>();

  async function setStatus(status: HostQueueStatus) {
    if (view.state !== 'ready' || statusSaving) return;
    statusSaving = true; statusError = '';
    const d = view.detail;
    const next = { ...d.queue, status, ...(status === 'closed' ? { waitingCount: 0, servingCount: 0 } : {}) };
    try {
      const saved = await saveHostQueue(next, failNextSave);
      failNextSave = false;
      view.detail = status === 'closed' ? { queue: saved, nowServing: null, waiting: [] } : { ...d, queue: saved };
      announcement = `Queue is now ${labels[status].toLowerCase()}.`;
    } catch {
      statusError = `Couldn’t change the status to ${labels[status].toLowerCase()}.`;
      lastStatusAttempt = status;
    } finally { statusSaving = false; }
  }
  let lastStatusAttempt = $state<HostQueueStatus>('open');

  // ---- Settings ----
  let capacity = $state('');
  let avgMinutes = $state('');
  let settingsErrors = $state<{ capacity?: string; avgMinutes?: string }>({});
  let saving = $state(false);
  let saveResult = $state<'idle' | 'saved' | 'failed'>('idle');
  let failNextSave = $state(false);

  async function saveSettings(event?: SubmitEvent) {
    event?.preventDefault();
    if (view.state !== 'ready' || saving) return;
    settingsErrors = validateSettings(capacity, avgMinutes, view.detail.waiting.length);
    if (settingsErrors.capacity || settingsErrors.avgMinutes) {
      saveResult = 'idle';
      document.getElementById(settingsErrors.capacity ? 'capacity' : 'avg-minutes')?.focus();
      return;
    }
    saving = true; saveResult = 'idle';
    try {
      const saved = await saveHostQueue({ ...view.detail.queue, capacity: Number(capacity), avgServiceMinutes: Number(avgMinutes) }, failNextSave);
      view.detail = { ...view.detail, queue: saved };
      saveResult = 'saved';
    } catch { saveResult = 'failed'; }
    finally { saving = false; failNextSave = false; }
  }
</script>

<svelte:head><title>Manage queue | LineFlow</title></svelte:head>
{#if hostSession.name}
  <a href={resolve('/host/dashboard')} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">← All queues</a>
  <p class="sr-only" aria-live="polite">{announcement}</p>

  {#if view.state === 'loading'}
    <p class="mt-4 rounded-control border border-line bg-white p-6" aria-busy="true">Loading queue…</p>
  {:else if view.state === 'error'}
    <div class="mt-4 rounded-control border border-line bg-white p-6">
      <h1 class="text-xl font-medium">Couldn’t load this queue</h1>
      <p class="mt-2 text-muted">Check your connection and try again.</p>
      <Button variant="secondary" class="mt-4" onclick={() => load()}>Try again</Button>
    </div>
  {:else if view.state === 'missing'}
    <div class="mt-4 rounded-control border border-line bg-white p-6">
      <h1 class="text-xl font-medium">Queue not found</h1>
      <p class="mt-2 text-muted">It may have been removed. Go back to your queues.</p>
    </div>
  {:else}
    {@const d = view.detail}
    <header class="mt-2 flex flex-wrap items-center gap-3">
      <h1 class="text-3xl font-medium tracking-tight">{d.queue.name}</h1>
      <StatusBadge label={labels[d.queue.status]} />
      <span class="text-sm text-muted">Code {d.queue.id}</span>
    </header>

    <div class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <!-- Left (desktop) / first (mobile): the line -->
      <section aria-labelledby="line-heading" class="space-y-4">
        <h2 id="line-heading" class="sr-only">The line</h2>
        <div class="rounded-control border-2 border-action bg-white p-5">
          <p class="text-sm text-muted">Now serving</p>
          {#if d.nowServing}
            <p class="mt-1 text-4xl font-medium tabular-nums">{d.nowServing.number}</p>
            <p>{d.nowServing.name}</p>
            <div class="mt-4 flex flex-wrap gap-2">
              <Button onclick={() => finishCurrent('completed')}>Complete</Button>
              <Button variant="secondary" onclick={() => skipDialog?.open()}>Skip</Button>
            </div>
          {:else}
            <p class="mt-1 text-xl font-medium">No one is being served</p>
            <div class="mt-4">
              <Button disabled={d.waiting.length === 0 || d.queue.status === 'closed'} onclick={callNext} aria-describedby="call-next-hint">Call next</Button>
              <p id="call-next-hint" class="mt-2 text-sm text-muted">
                {d.queue.status === 'closed' ? 'Open the queue to call people.' : d.waiting.length === 0 ? 'The line is empty.' : `Next up: ${d.waiting[0].number}, ${d.waiting[0].name}`}
              </p>
            </div>
          {/if}
        </div>

        <div class="rounded-control border border-line bg-white p-5">
          <h3 class="font-medium">Waiting <span class="text-muted">({d.waiting.length} / {d.queue.capacity})</span></h3>
          {#if d.waiting.length === 0}
            <p class="mt-3 text-muted">No one is waiting. Share the queue so people can join.</p>
          {:else}
            <ol class="mt-3 divide-y divide-line">
              {#each d.waiting as person, i (person.number)}
                <li class="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><span class="mr-3 inline-block w-6 text-muted tabular-nums">{i + 1}</span><strong class="tabular-nums">{person.number}</strong> {person.name}</span>
                  <span class="text-sm text-muted">joined {person.joinedMinutesAgo} min ago</span>
                </li>
              {/each}
            </ol>
          {/if}
        </div>
      </section>

      <!-- Right (desktop) / below (mobile): controls and settings -->
      <aside aria-label="Queue controls and settings" class="space-y-4">
        <section aria-labelledby="status-heading" class="rounded-control border border-line bg-white p-5">
          <h2 id="status-heading" class="font-medium">Queue status</h2>
          <div class="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={d.queue.status === 'open' || statusSaving} onclick={() => setStatus('open')}>Open</Button>
            <Button variant="secondary" disabled={d.queue.status !== 'open' || statusSaving} onclick={() => setStatus('paused')}>Pause</Button>
            <Button variant="secondary" disabled={d.queue.status === 'closed' || statusSaving} onclick={() => closeDialog?.open()}>Close</Button>
          </div>
          <p class="mt-2 text-sm text-muted">
            {statusSaving ? 'Saving…' : d.queue.status === 'paused' ? 'Paused: no new people can join, but you can keep serving.' : d.queue.status === 'closed' ? 'Closed: open it to accept people.' : 'Open: people can join.'}
          </p>
          {#if statusError}
            <div role="alert" class="mt-2 text-sm text-red-800">{statusError}
              <button type="button" class="ml-1 underline" onclick={() => (lastStatusAttempt === 'closed' ? closeDialog?.open() : setStatus(lastStatusAttempt))}>Retry</button>
            </div>
          {/if}
        </section>

        <section aria-labelledby="settings-heading" class="rounded-control border border-line bg-white p-5">
          <h2 id="settings-heading" class="font-medium">Settings</h2>
          <form novalidate onsubmit={saveSettings} class="mt-3 space-y-4">
            <div><TextField id="capacity" label="Capacity" inputmode="numeric" bind:value={capacity} error={settingsErrors.capacity} oninput={() => (saveResult = 'idle')} /></div>
            <div><TextField id="avg-minutes" label="Average service time (minutes)" inputmode="numeric" bind:value={avgMinutes} error={settingsErrors.avgMinutes} oninput={() => (saveResult = 'idle')} /></div>
            <Button type="submit" loading={saving} loadingLabel="Saving…">Save settings</Button>
            {#if saveResult === 'saved'}
              <p role="status" class="text-sm text-action">Settings saved.</p>
            {:else if saveResult === 'failed'}
              <div role="alert" class="rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                Couldn’t save. Your changes are still here.
                <button type="button" class="ml-1 underline" onclick={() => saveSettings()}>Retry</button>
              </div>
            {/if}
          </form>
        </section>

        <section aria-labelledby="share-heading" class="rounded-control border border-line bg-white p-5">
          <h2 id="share-heading" class="font-medium">Share</h2>
          <p class="mt-1 text-sm text-muted">Send people the join link for code {d.queue.id}.</p>
          <div class="mt-3 flex flex-wrap gap-2"><ShareQueueButton queueId={d.queue.id} queueName={d.queue.name} /></div>
        </section>

        <details class="rounded-control border border-dashed border-line bg-white p-4 text-sm">
          <summary class="cursor-pointer font-medium">Demo controls (mock data)</summary>
          <label class="mt-3 flex items-center gap-2"><input type="checkbox" bind:checked={failNextSave} class="size-4" /> Make the next save fail</label>
          <Button variant="secondary" class="mt-3" onclick={() => load(true)}>Simulate load error</Button>
        </details>
      </aside>
    </div>

    <ConfirmDialog bind:this={closeDialog} title="Close this queue?"
      message="Everyone still waiting will be removed and no one new can join until you open it again."
      confirmLabel="Close queue" onconfirm={() => setStatus('closed')} />
    <ConfirmDialog bind:this={skipDialog} title="Skip this person?"
      message="They’ll lose their turn and be told they were skipped." confirmLabel="Skip" onconfirm={() => finishCurrent('skipped')} />
  {/if}
{/if}
