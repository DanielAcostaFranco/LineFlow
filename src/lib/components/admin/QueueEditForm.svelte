<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import {
    AdminApiError, adminRequest, customerAccessOptions, domainsError, parseDomains, type AdminQueue, type CustomerAccess
  } from '#lib/client/admin-api.ts';

  /** Admin form for one queue's settings. Used inline on the admin dashboard and in the Queues page dialog. */
  let { queue, takenNames, onsaved, oncancel, idPrefix = 'edit' }: {
    queue: AdminQueue; takenNames: string[]; onsaved: (name: string) => void; oncancel: () => void; idPrefix?: string;
  } = $props();

  const selectClass = 'mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3';
  // The form starts from the saved values and is then edited locally.
  // svelte-ignore state_referenced_locally
  let edit = $state({
    name: queue.name, capacity: String(queue.capacity), slots: String(queue.serviceSlots ?? 1),
    minutes: String(queue.averageServiceMinutes), visibility: queue.visibility, access: queue.customerAccess as CustomerAccess,
    domains: queue.allowedEmailDomains.join(', ')
  });
  let errors = $state<{ name?: string; capacity?: string; slots?: string; minutes?: string; domains?: string }>({});
  let saving = $state(false);
  let error = $state('');
  const id = (field: string) => `${idPrefix}-${field}`;

  export function focusFirst() { document.getElementById(id('name'))?.focus(); }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (saving) return;
    const trimmed = edit.name.trim();
    const c = Number(edit.capacity), sl = Number(edit.slots), m = Number(edit.minutes);
    const next: typeof errors = {};
    if (!trimmed) next.name = 'Enter a queue name.';
    else if (trimmed.length > 80) next.name = 'Keep the name to 80 characters or fewer.';
    else if (takenNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) next.name = 'You already have a queue with this name.';
    if (!/^\d+$/.test(edit.capacity.trim()) || c < 1 || c > 1000) next.capacity = 'Use a whole number from 1 to 1000.';
    if (!/^\d+$/.test(edit.slots.trim()) || sl < 1 || sl > 100) next.slots = 'Use a whole number from 1 to 100.';
    if (edit.minutes.trim() === '' || !Number.isFinite(m) || m < 0 || m > 600) next.minutes = 'Enter minutes from 0 to 600.';
    next.domains = domainsError(edit.access, edit.domains) || undefined;
    errors = next;
    const firstBad = (['name', 'capacity', 'slots', 'minutes', 'domains'] as const).find((key) => next[key]);
    if (firstBad) { document.getElementById(id(firstBad))?.focus(); return; }
    saving = true; error = '';
    try {
      await adminRequest('PATCH', `/api/queues/${queue.id}`, {
        name: trimmed, capacity: c, serviceSlots: sl, averageServiceMinutes: m, visibility: edit.visibility, customerAccess: edit.access,
        ...(edit.access === 'organization_email' ? { allowedEmailDomains: parseDomains(edit.domains) } : {})
      });
      await invalidateAll();
      onsaved(trimmed);
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Couldn’t save the queue. Try again.';
    } finally { saving = false; }
  }
</script>

<form novalidate onsubmit={save} class="space-y-3" aria-label={`Settings for ${queue.name}`}>
  <FormAlert message={error} />
  <div><TextField id={id('name')} label="Queue name" bind:value={edit.name} error={errors.name} /></div>
  <div class="grid gap-3 sm:grid-cols-3">
    <div><TextField id={id('capacity')} label="Capacity" inputmode="numeric" bind:value={edit.capacity} error={errors.capacity} /></div>
    <div><TextField id={id('slots')} label="Staff serving" inputmode="numeric" bind:value={edit.slots} error={errors.slots} /></div>
    <div><TextField id={id('minutes')} label="Minutes each" inputmode="decimal" bind:value={edit.minutes} error={errors.minutes} /></div>
  </div>
  <label class="block text-sm font-medium">Visibility
    <select bind:value={edit.visibility} class={selectClass}>
      <option value="public">Public: listed under your organization code (if on)</option><option value="private">Private: only people with the link</option>
    </select>
  </label>
  <label class="block text-sm font-medium">Who can join
    <select bind:value={edit.access} class={selectClass}>
      {#each customerAccessOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
    </select>
  </label>
  {#if edit.access === 'organization_email'}
    <div><TextField id={id('domains')} label="Allowed email domains" hint="Separate with commas, like byu.edu, byui.edu" bind:value={edit.domains} error={errors.domains} /></div>
  {/if}
  {#if edit.access === 'guest'}<p class="text-xs text-muted">People without an account pass a quick captcha.</p>{/if}
  <div class="flex flex-wrap gap-2 pt-1">
    <Button type="submit" loading={saving} loadingLabel="Saving…">Save changes</Button>
    <Button variant="secondary" onclick={oncancel}>Cancel</Button>
  </div>
</form>
