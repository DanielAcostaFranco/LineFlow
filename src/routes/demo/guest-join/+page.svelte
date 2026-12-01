<script lang="ts">
  import { page } from '$app/state';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import Turnstile from '#lib/components/Turnstile.svelte';
  import { apiErrorMessage, networkErrorMessage } from '#lib/client/auth-forms.ts';

  // Cloudflare's public test key (always passes, widget visible) when no real key is configured.
  const TEST_SITE_KEY = '1x00000000000000000000AA';

  type PublicQueue = { id: string; name: string; status: string; waitingCount: number };
  type Ticket = { id: string; ticketCode: string; status: string; position: number | null };

  let { data } = $props();
  let siteKey = $derived(data.turnstileSiteKey ?? TEST_SITE_KEY);
  let queues = $state<PublicQueue[] | null>(null);
  let queueId = $state(page.url.searchParams.get('queue') ?? '');
  let name = $state('');
  let captchaToken = $state('');
  let nameError = $state<string | undefined>();
  let message = $state('');
  let pending = $state(false);
  let view = $state<'form' | 'ticket' | 'left'>('form');
  let ticket = $state<Ticket | null>(null);
  let leaveDialog = $state<ConfirmDialog>();

  // With no open queue to join for real, the demo runs on sample data so it always works.
  let simulated = $derived(queues !== null && queues.length === 0);
  let queueName = $derived(simulated ? 'Sample queue' : (queues?.find((q) => q.id === queueId)?.name ?? ''));
  let canLeave = $derived(ticket?.status === 'waiting' || ticket?.status === 'called');

  $effect(() => {
    fetch('/api/queues')
      .then((r) => r.json())
      .then((body: { queues?: PublicQueue[] }) => {
        queues = (body.queues ?? []).filter((q) => q.status === 'open');
        if (!queueId && queues.length) queueId = queues[0].id;
      })
      .catch(() => (queues = []));
  });

  // If this browser already holds a ticket for the selected queue (guest cookie), show it.
  $effect(() => {
    if (!queueId) return;
    const id = queueId;
    fetch(`/api/queues/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { myEntry?: Ticket | null } | null) => {
        if (id !== queueId || !body?.myEntry) return;
        ticket = body.myEntry;
        view = 'ticket';
      })
      .catch(() => {});
  });

  async function join(event: SubmitEvent) {
    event.preventDefault();
    message = '';
    nameError = name.trim() ? undefined : 'Enter your name.';
    if (nameError) return;
    if (!captchaToken) {
      message = 'Complete the captcha to continue.';
      return;
    }
    if (simulated) {
      ticket = { id: 'sample', ticketCode: 'A–028', status: 'waiting', position: 4 };
      view = 'ticket';
      return;
    }
    pending = true;
    try {
      const response = await fetch(`/api/queues/${encodeURIComponent(queueId)}/join`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), captchaToken })
      });
      if (!response.ok) {
        message = await apiErrorMessage(response, 'We couldn’t add you to the line. Please try again.');
        return;
      }
      const body = (await response.json()) as { entry: Ticket; position: number };
      ticket = { ...body.entry, position: body.position };
      view = 'ticket';
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }

  async function leave() {
    if (!ticket) return;
    if (simulated) {
      view = 'left';
      return;
    }
    pending = true;
    message = '';
    try {
      const response = await fetch(`/api/entries/${encodeURIComponent(ticket.id)}`, { method: 'DELETE' });
      if (!response.ok) {
        message = await apiErrorMessage(response, 'We couldn’t remove you from the line. Please try again.');
        return;
      }
      view = 'left';
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }

  function joinAgain() {
    ticket = null;
    captchaToken = '';
    message = '';
    view = 'form';
  }
</script>

<svelte:head><title>Guest join demo | LineFlow</title></svelte:head>

{#if view === 'ticket' && ticket}
  <AuthCard title="You’re in line" intro={queueName ? `${queueName} · Ticket ${ticket.ticketCode}` : `Ticket ${ticket.ticketCode}`}>
    {#if ticket.status === 'called'}
      <p class="mt-6 text-center text-3xl font-medium">It’s your turn</p>
    {:else}
      <p class="mt-6 text-center text-6xl font-medium tabular-nums">{ticket.position ?? '—'}</p>
      <p class="mt-1 text-center text-muted">Your place in line</p>
    {/if}
    <div class="mt-6 space-y-3">
      <FormAlert {message} />
      {#if canLeave}
        <Button variant="secondary" class="w-full" loading={pending} loadingLabel="Leaving…" onclick={() => leaveDialog?.open()}>Leave the line</Button>
      {/if}
    </div>
  </AuthCard>
  <ConfirmDialog bind:this={leaveDialog} title="Leave the line?" message="You’ll lose your place." confirmLabel="Leave" onconfirm={leave} />
{:else if view === 'left'}
  <AuthCard title="You left the line" intro="Your place has been released.">
    <Button class="mt-6 w-full" onclick={joinAgain}>Join again</Button>
  </AuthCard>
{:else}
  <AuthCard title="Join the line" intro="No account needed.">
    {#if queues === null}
      <p class="mt-6 text-sm text-muted">Loading queues…</p>
    {/if}
    <form novalidate class="mt-6 space-y-5" onsubmit={join}>
      {#if queues && queues.length > 1}
        <div>
          <label for="queue" class="block text-sm font-medium">Queue</label>
          <select id="queue" bind:value={queueId} class="mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3 py-2">
            {#each queues as q (q.id)}<option value={q.id}>{q.name} · {q.waitingCount} waiting</option>{/each}
          </select>
        </div>
      {/if}
      <div>
        <TextField id="guest-name" label="Your name" autocomplete="given-name" bind:value={name} error={nameError}
          oninput={() => { nameError = undefined; message = ''; }} />
      </div>
      <Turnstile {siteKey} bind:token={captchaToken} />
      <FormAlert {message} />
      <Button type="submit" class="w-full" loading={pending} loadingLabel="Joining…" disabled={queues === null}>Join the line</Button>
    </form>
    {#snippet footer()}
      <p class="text-muted">
        {simulated ? 'Sample queue (nothing is saved).' : `Real queue: ${queueName}.`}
        {data.turnstileSiteKey ? 'Using your Turnstile key.' : 'Cloudflare test captcha.'}
      </p>
    {/snippet}
  </AuthCard>
{/if}
