<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import { invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import StatusBadge from '#lib/components/StatusBadge.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import {
    AdminApiError, adminRequest, customerAccessOptions, parseDomains, validDomain, type AdminMember, type AdminQueue, type CustomerAccess
  } from '#lib/client/admin-api.ts';

  let { queues, members, canWrite }: { queues: AdminQueue[]; members: AdminMember[]; canWrite: boolean } = $props();

  const statusLabels = { open: 'Open', paused: 'Paused', closed: 'Closed' };
  const accessLabels: Record<CustomerAccess, string> = { guest: 'No account needed', account: 'Account required', verified_account: 'Verified account required', organization_email: 'Organization email only' };
  const accessLabel = (queue: AdminQueue) => queue.customerAccess === 'organization_email'
    ? `Only ${queue.allowedEmailDomains.map((d) => '@' + d).join(', ')} emails` : accessLabels[queue.customerAccess];
  /** Returns an error message, or '' when the domain list fits the chosen access. */
  function domainsError(access: CustomerAccess, text: string) {
    if (access !== 'organization_email') return '';
    const list = parseDomains(text);
    if (list.length === 0) return 'Add your organization’s email domain, like example.edu.';
    const bad = list.find((d) => !validDomain(d));
    return bad ? `“${bad}” isn’t a domain. Use something like example.edu.` : list.length > 10 ? 'Use 10 domains or fewer.' : '';
  }
  const selectClass = 'mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3';
  const nameOf = (id: string) => { const m = members.find((x) => x.userId === id); return m ? m.name || m.email : 'Former member'; };

  let status = $state('');
  let error = $state('');

  // ---- Reassign hosts on an existing queue ----
  let editingId = $state<string | null>(null);
  let editHosts = $state<string[]>([]);
  let savingHosts = $state(false);

  function startEdit(queue: AdminQueue) { settingsId = null; editingId = queue.id; editHosts = [...queue.hostIds]; status = ''; error = ''; }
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

  // ---- Edit a queue's settings ----
  let settingsId = $state<string | null>(null);
  let edit = $state({ name: '', capacity: '', slots: '', minutes: '', visibility: 'public' as 'public' | 'private', access: 'guest' as CustomerAccess, domains: '' });
  let editErrors = $state<{ name?: string; capacity?: string; slots?: string; minutes?: string; domains?: string }>({});
  let savingSettings = $state(false);

  function startSettings(queue: AdminQueue) {
    editingId = null; settingsId = queue.id; editErrors = {}; status = ''; error = '';
    edit = {
      name: queue.name, capacity: String(queue.capacity), slots: String(queue.serviceSlots ?? 1),
      minutes: String(queue.averageServiceMinutes), visibility: queue.visibility, access: queue.customerAccess,
      domains: queue.allowedEmailDomains.join(', ')
    };
  }

  async function saveSettings(event: SubmitEvent, queue: AdminQueue) {
    event.preventDefault();
    if (savingSettings) return;
    const trimmed = edit.name.trim();
    const c = Number(edit.capacity), sl = Number(edit.slots), m = Number(edit.minutes);
    const next: typeof editErrors = {};
    if (!trimmed) next.name = 'Enter a queue name.';
    else if (trimmed.length > 80) next.name = 'Keep the name to 80 characters or fewer.';
    else if (queues.some((q) => q.id !== queue.id && q.name.toLowerCase() === trimmed.toLowerCase())) next.name = 'You already have a queue with this name.';
    if (!/^\d+$/.test(edit.capacity.trim()) || c < 1 || c > 1000) next.capacity = 'Use a whole number from 1 to 1000.';
    if (!/^\d+$/.test(edit.slots.trim()) || sl < 1 || sl > 100) next.slots = 'Use a whole number from 1 to 100.';
    if (edit.minutes.trim() === '' || !Number.isFinite(m) || m < 0 || m > 600) next.minutes = 'Enter minutes from 0 to 600.';
    next.domains = domainsError(edit.access, edit.domains) || undefined;
    editErrors = next;
    const firstBad = (['name', 'capacity', 'slots', 'minutes', 'domains'] as const).find((key) => next[key]);
    if (firstBad) { document.getElementById(`edit-${firstBad}`)?.focus(); return; }
    savingSettings = true; status = ''; error = '';
    try {
      await adminRequest('PATCH', `/api/queues/${queue.id}`, {
        name: trimmed, capacity: c, serviceSlots: sl, averageServiceMinutes: m, visibility: edit.visibility, customerAccess: edit.access,
        ...(edit.access === 'organization_email' ? { allowedEmailDomains: parseDomains(edit.domains) } : {})
      });
      await invalidateAll();
      status = `${trimmed} saved.`;
      settingsId = null;
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Couldn’t save the queue. Try again.';
    } finally { savingSettings = false; }
  }

  // Arriving from a queue card's edit icon (/admin?edit=<id>#queues) opens that queue's form.
  onMount(async () => {
    const id = page.url.searchParams.get('edit');
    const queue = id && queues.find((q) => q.id === id);
    if (!queue) return;
    startSettings(queue);
    await tick();
    const field = document.getElementById('edit-name');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  });

  // ---- Delete ----
  let deleteDialog = $state<ConfirmDialog>();
  let deleting = $state<AdminQueue | null>(null);
  function askDelete(queue: AdminQueue) { deleting = queue; deleteDialog?.open(); }
  async function confirmDelete() {
    const queue = deleting;
    if (!queue) return;
    status = ''; error = '';
    try {
      await adminRequest('DELETE', `/api/queues/${queue.id}`);
      await invalidateAll();
      status = `${queue.name} deleted.`;
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Couldn’t delete the queue. Try again.';
    } finally { deleting = null; }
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
  let access = $state<CustomerAccess>('guest');
  let domains = $state('');
  let hostIds = $state<string[]>([]);
  let errors = $state<{ name?: string; capacity?: string; minutes?: string; domains?: string }>({});
  let creating = $state(false);
  let showCreate = $state(false);

  async function openCreate() {
    showCreate = true; errors = {};
    await tick();
    document.getElementById('queue-name')?.focus();
  }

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
    next.domains = domainsError(access, domains) || undefined;
    errors = next;
    if (next.name || next.capacity || next.minutes || next.domains) {
      document.getElementById(next.name ? 'queue-name' : next.capacity ? 'queue-capacity' : next.minutes ? 'queue-minutes' : 'queue-domains')?.focus();
      return;
    }
    creating = true; status = ''; error = '';
    try {
      await adminRequest('POST', '/api/queues', { name: trimmed, capacity: c, averageServiceMinutes: m, visibility, customerAccess: access, hostIds,
        ...(access === 'organization_email' ? { allowedEmailDomains: parseDomains(domains) } : {}) });
      await invalidateAll();
      status = `${trimmed} created. It starts paused until a host opens it.`;
      name = ''; capacity = '25'; minutes = '5'; visibility = 'public'; access = 'guest'; domains = ''; hostIds = [];
      showCreate = false;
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
                  <p class="text-sm text-muted">{queue.visibility === 'private' ? 'Private link only' : 'Public'} · {accessLabel(queue)} · ~{queue.averageServiceMinutes} min each</p>
                </div>
                <div class="flex items-center gap-3">
                  <span class="text-sm tabular-nums"><strong>{queue.waitingCount}</strong> / {queue.capacity} waiting</span>
                  <StatusBadge label={statusLabels[queue.status]} />
                </div>
              </div>
              {#if settingsId === queue.id}
                <form novalidate onsubmit={(e) => saveSettings(e, queue)} class="mt-3 space-y-3 rounded-control border border-line p-3" aria-label={`Settings for ${queue.name}`}>
                  <div><TextField id="edit-name" label="Queue name" bind:value={edit.name} error={editErrors.name} /></div>
                  <div class="grid gap-3 sm:grid-cols-3">
                    <div><TextField id="edit-capacity" label="Capacity" inputmode="numeric" bind:value={edit.capacity} error={editErrors.capacity} /></div>
                    <div><TextField id="edit-slots" label="Staff serving" inputmode="numeric" bind:value={edit.slots} error={editErrors.slots} /></div>
                    <div><TextField id="edit-minutes" label="Minutes each" inputmode="decimal" bind:value={edit.minutes} error={editErrors.minutes} /></div>
                  </div>
                  <div class="grid gap-3">
                    <label class="block text-sm font-medium">Visibility
                      <select bind:value={edit.visibility} class={selectClass}>
                        <option value="public">Public: anyone with the organization code</option><option value="private">Private: only people with the link</option>
                      </select>
                    </label>
                    <label class="block text-sm font-medium">Who can join
                      <select bind:value={edit.access} class={selectClass}>
                        {#each customerAccessOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
                      </select>
                    </label>
                  </div>
                  {#if edit.access === 'organization_email'}
                    <div><TextField id="edit-domains" label="Allowed email domains" hint="Separate with commas, like byu.edu, byui.edu" bind:value={edit.domains} error={editErrors.domains} /></div>
                  {/if}
                  {#if edit.access === 'guest'}<p class="text-xs text-muted">People without an account pass a quick captcha.</p>{/if}
                  <div class="flex flex-wrap gap-2">
                    <Button type="submit" loading={savingSettings} loadingLabel="Saving…">Save changes</Button>
                    <Button variant="secondary" onclick={() => (settingsId = null)}>Cancel</Button>
                  </div>
                </form>
              {:else if editingId === queue.id}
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
                <div class="mt-2 text-sm">
                  <p class={queue.hostIds.length ? 'text-muted' : 'text-red-800'}>
                    {queue.hostIds.length ? 'Hosts: ' + queue.hostIds.map(nameOf).join(', ') : 'No hosts assigned'}
                  </p>
                  <!-- Actions always sit bottom-right of the card, whatever the width. -->
                  <div class="mt-1 flex flex-wrap justify-end gap-x-4">
                  {#if queue.status !== 'closed'}
                      <button type="button" disabled={!canWrite || switchingId !== null} onclick={() => setOpen(queue, queue.status !== 'open')}
                        class="min-h-11 underline underline-offset-4 disabled:opacity-50">{queue.status === 'open' ? 'Pause' : 'Start'}<span class="sr-only"> {queue.name}</span></button>
                      <button type="button" disabled={!canWrite} onclick={() => startSettings(queue)}
                        class="min-h-11 underline underline-offset-4 disabled:opacity-50">Edit<span class="sr-only"> {queue.name}</span></button>
                      <a href={resolve('/host/queues/[id]', { id: queue.id })} class="inline-flex min-h-11 items-center underline underline-offset-4">See queue<span class="sr-only"> {queue.name}</span></a>
                      <button type="button" disabled={!canWrite} onclick={() => startEdit(queue)}
                        class="min-h-11 underline underline-offset-4 disabled:opacity-50">Assign hosts<span class="sr-only"> for {queue.name}</span></button>
                      <button type="button" disabled={!canWrite} onclick={() => askDelete(queue)}
                        class="min-h-11 text-red-800 underline underline-offset-4 disabled:opacity-50">Delete<span class="sr-only"> {queue.name}</span></button>
                  {:else}
                    <button type="button" disabled={!canWrite} onclick={() => askDelete(queue)}
                      class="min-h-11 text-red-800 underline underline-offset-4 disabled:opacity-50">Delete<span class="sr-only"> {queue.name}</span></button>
                  {/if}
                  </div>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    {#if !showCreate}
      <button type="button" onclick={openCreate} disabled={!canWrite}
        class="flex min-h-14 w-full items-center justify-center gap-2 rounded-control border border-dashed border-muted bg-white px-4 font-medium transition-colors hover:bg-sage disabled:opacity-50">
        <span aria-hidden="true" class="text-xl leading-none">+</span> Create a queue
      </button>
    {:else}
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
      <label class="block text-sm font-medium">Visibility
        <select bind:value={visibility} class={selectClass}>
          <option value="public">Public: anyone with the organization code</option><option value="private">Private: only people with the link</option>
        </select>
      </label>
      <label class="block text-sm font-medium">Who can join
        <select bind:value={access} class={selectClass}>
          {#each customerAccessOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
        </select>
      </label>
      {#if access === 'organization_email'}
        <div><TextField id="queue-domains" label="Allowed email domains" hint="Separate with commas, like byu.edu, byui.edu" bind:value={domains} error={errors.domains} /></div>
      {/if}
      {#if access === 'guest'}<p class="text-xs text-muted">People without an account pass a quick captcha.</p>{/if}
      <fieldset>
        <legend class="text-sm font-medium">Hosts</legend>
        {#each members as member (member.userId)}
          <label class="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" value={member.userId} bind:group={hostIds} class="size-4" />
            {member.name || member.email} <span class="text-muted">({member.role === 'admin' ? 'Admin' : 'Host'})</span>
          </label>
        {/each}
      </fieldset>
      <div class="flex gap-2">
        <Button type="submit" class="flex-1" loading={creating} loadingLabel="Creating…" disabled={!canWrite}>Create queue</Button>
        <Button variant="secondary" onclick={() => (showCreate = false)}>Cancel</Button>
      </div>
    </form>
    {/if}
  </div>
</section>

<ConfirmDialog bind:this={deleteDialog} title={`Delete ${deleting?.name ?? 'this queue'}?`}
  message={deleting && deleting.waitingCount + deleting.calledCount > 0
    ? `${deleting.waitingCount + deleting.calledCount} people in line will lose their place. The queue and its history are removed for good.`
    : 'The queue and its history are removed for good. Its link and QR code stop working.'}
  confirmLabel="Delete queue" onconfirm={confirmDelete} />
