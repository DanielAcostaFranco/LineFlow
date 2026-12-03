<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import StatusBadge from '#lib/components/StatusBadge.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { AdminApiError, adminRequest, type AdminMember, type AdminQueue } from '#lib/client/admin-api.ts';

  let { queues, members, canWrite }: { queues: AdminQueue[]; members: AdminMember[]; canWrite: boolean } = $props();

  const statusLabels = { open: 'Open', paused: 'Paused', closed: 'Closed' };
  const nameOf = (id: string) => { const m = members.find((x) => x.userId === id); return m ? m.name || m.email : 'Former member'; };

  let status = $state('');
  let error = $state('');

  // ---- Reassign hosts on an existing queue ----
  let editingId = $state<string | null>(null);
  let editHosts = $state<string[]>([]);
  let savingHosts = $state(false);

  function startEdit(queue: AdminQueue) { editingId = queue.id; editHosts = [...queue.hostIds]; status = ''; error = ''; }
  async function saveHosts(queue: AdminQueue) {
    if (savingHosts) return;
    savingHosts = true; status = ''; error = '';
    try {
      await adminRequest('PUT', `/api/queues/${queue.id}/hosts`, { hostIds: editHosts });
      await invalidateAll();
      status = editHosts.length ? `Hosts updated for ${queue.name}.` : `${queue.name} has no hosts now. Only admins can run it.`;
      editingId = null;
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Couldn’t update the hosts. Try again.';
    } finally { savingHosts = false; }
  }

  // ---- Start / pause right from the list ----
  let switchingId = $state<string | null>(null);
  async function setOpen(queue: AdminQueue, open: boolean) {
    if (switchingId) return;
    switchingId = queue.id; status = ''; error = '';
    try {
      await adminRequest('POST', `/api/queues/${queue.id}/${open ? 'open' : 'pause'}`);
      await invalidateAll();
      status = open ? `${queue.name} started. Customers can join.` : `${queue.name} paused. No new customers can join.`;
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Couldn’t update the queue. Try again.';
    } finally { switchingId = null; }
  }

  // ---- Create a queue ----
  let name = $state('');
  let capacity = $state('25');
  let minutes = $state('5');
  let visibility = $state<'public' | 'private'>('public');
  let hostIds = $state<string[]>([]);
  let errors = $state<{ name?: string; capacity?: string; minutes?: string }>({});
  let creating = $state(false);

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (creating) return;
    const next: typeof errors = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = 'Enter a queue name.';
    else if (trimmed.length > 80) next.name = 'Keep the name to 80 characters or fewer.';
    else if (queues.some((q) => q.name.toLowerCase() === trimmed.toLowerCase())) next.name = 'You already have a queue with this name.';
    const c = Number(capacity);
    if (!/^\d+$/.test(capacity.trim()) || c < 1 || c > 1000) next.capacity = 'Capacity must be a whole number from 1 to 1000.';
    const m = Number(minutes);
    if (minutes.trim() === '' || !Number.isFinite(m) || m < 0 || m > 600) next.minutes = 'Enter minutes from 0 to 600.';
    errors = next;
    if (next.name || next.capacity || next.minutes) {
      document.getElementById(next.name ? 'queue-name' : next.capacity ? 'queue-capacity' : 'queue-minutes')?.focus();
      return;
    }
    creating = true; status = ''; error = '';
    try {
      await adminRequest('POST', '/api/queues', { name: trimmed, capacity: c, averageServiceMinutes: m, visibility, hostIds });
      await invalidateAll();
      status = `${trimmed} created. It starts paused until a host opens it.`;
      name = ''; capacity = '25'; minutes = '5'; visibility = 'public'; hostIds = [];
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Couldn’t create the queue. Try again.';
    } finally { creating = false; }
  }
</script>

<section id="queues" aria-labelledby="queues-heading" class="scroll-mt-4">
  <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Queues</p>
  <h2 id="queues-heading" class="mt-1 text-2xl font-medium tracking-tight">Queues and hosts</h2>

  <div class="mt-4 space-y-3">
    {#if status}<p role="status" class="rounded-control border border-line bg-sage p-3 text-sm">{status}</p>{/if}
    <FormAlert message={error} />
  </div>

  <div class="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
    <div class="rounded-control border border-line bg-white">
      {#if queues.length === 0}
        <p class="p-6 text-muted">No queues yet. Create the first one.</p>
      {:else}
        <ul class="divide-y divide-line">
          {#each queues as queue (queue.id)}
            <li class="px-5 py-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="font-medium">{queue.name}</p>
                  <p class="text-sm text-muted">{queue.visibility === 'private' ? 'Private link only' : 'Public'} · ~{queue.averageServiceMinutes} min each</p>
                </div>
                <div class="flex items-center gap-3">
                  <span class="text-sm tabular-nums"><strong>{queue.waitingCount}</strong> / {queue.capacity} waiting</span>
                  <StatusBadge label={statusLabels[queue.status]} />
                </div>
              </div>
              {#if editingId === queue.id}
                <fieldset class="mt-3 rounded-control border border-line p-3">
                  <legend class="px-1 text-sm font-medium">Hosts for {queue.name}</legend>
                  {#each members as member (member.userId)}
                    <label class="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" value={member.userId} bind:group={editHosts} class="size-4" />
                      {member.name || member.email} <span class="text-muted">({member.role === 'admin' ? 'Admin' : 'Host'})</span>
                    </label>
                  {/each}
                  <div class="mt-2 flex flex-wrap gap-2">
                    <Button onclick={() => saveHosts(queue)} loading={savingHosts} loadingLabel="Saving…">Save hosts</Button>
                    <Button variant="secondary" onclick={() => (editingId = null)}>Cancel</Button>
                  </div>
                </fieldset>
              {:else}
                <div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p class={queue.hostIds.length ? 'text-muted' : 'text-red-800'}>
                    {queue.hostIds.length ? 'Hosts: ' + queue.hostIds.map(nameOf).join(', ') : 'No hosts assigned'}
                  </p>
                  {#if queue.status !== 'closed'}
                    <span class="flex flex-wrap gap-4">
                      <button type="button" disabled={!canWrite || switchingId !== null} onclick={() => setOpen(queue, queue.status !== 'open')}
                        class="min-h-11 underline underline-offset-4 disabled:opacity-50">{queue.status === 'open' ? 'Pause' : 'Start'}<span class="sr-only"> {queue.name}</span></button>
                      <a href={resolve('/host/queues/[id]', { id: queue.id })} class="inline-flex min-h-11 items-center underline underline-offset-4">Run queue<span class="sr-only"> {queue.name}</span></a>
                      <button type="button" disabled={!canWrite} onclick={() => startEdit(queue)}
                        class="min-h-11 underline underline-offset-4 disabled:opacity-50">Assign hosts<span class="sr-only"> for {queue.name}</span></button>
                    </span>
                  {/if}
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <form novalidate onsubmit={create} aria-labelledby="create-heading" class="space-y-4 rounded-control border border-line bg-white p-5">
      <div>
        <h3 id="create-heading" class="font-medium">Create a queue</h3>
        <p class="mt-1 text-sm text-muted">New queues start paused until a host opens them.</p>
      </div>
      <div><TextField id="queue-name" label="Queue name" bind:value={name} error={errors.name} /></div>
      <div class="grid grid-cols-2 gap-3">
        <div><TextField id="queue-capacity" label="Capacity" inputmode="numeric" bind:value={capacity} error={errors.capacity} /></div>
        <div><TextField id="queue-minutes" label="Minutes each" inputmode="decimal" bind:value={minutes} error={errors.minutes} /></div>
      </div>
      <label class="block text-sm font-medium">Who can join
        <select bind:value={visibility} class="mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3">
          <option value="public">Public: anyone with the code</option><option value="private">Private: only people with the link</option>
        </select>
      </label>
      <fieldset>
        <legend class="text-sm font-medium">Hosts</legend>
        {#each members as member (member.userId)}
          <label class="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" value={member.userId} bind:group={hostIds} class="size-4" />
            {member.name || member.email} <span class="text-muted">({member.role === 'admin' ? 'Admin' : 'Host'})</span>
          </label>
        {/each}
      </fieldset>
      <Button type="submit" class="w-full" loading={creating} loadingLabel="Creating…" disabled={!canWrite}>Create queue</Button>
    </form>
  </div>
</section>
