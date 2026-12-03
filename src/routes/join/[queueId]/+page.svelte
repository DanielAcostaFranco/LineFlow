<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import Turnstile from '#lib/components/Turnstile.svelte';
  import { apiErrorMessage, authLink, networkErrorMessage } from '#lib/client/auth-forms.ts';
  import { estimatedWaitMinutes, finalMessages, type CustomerEntry, type PublicQueueView } from '#lib/client/customer-ticket.ts';

  let { data } = $props();

  // svelte-ignore state_referenced_locally
  let view = $state<PublicQueueView>(data.detail as PublicQueueView);
  // The ticket we're following, kept after it leaves the line so we can show how it ended.
  // svelte-ignore state_referenced_locally
  let ticket = $state<CustomerEntry | null>(view.myEntry);
  let finalStatus = $state<string | null>(null);

  let name = $state('');
  let nameError = $state<string | undefined>();
  let captchaToken = $state('');
  let message = $state('');
  let pending = $state(false);
  let leaveDialog = $state<ConfirmDialog>();

  let queue = $derived(view.queue);
  // For lines limited to an organization's email domain (e.g. @byu.edu).
  let domains = $derived(queue.allowedEmailDomains ?? []);
  let domainList = $derived(domains.length ? domains.map((d) => `an @${d}`).join(' or ') : 'an organization');
  let emailAllowed = $derived.by(() => {
    const domain = user?.email?.toLowerCase().split('@')[1] ?? '';
    return domains.some((d) => domain === d || domain.endsWith(`.${d}`));
  });
  let user = $derived(page.data.user as { name?: string; email: string; emailVerified?: boolean } | null);
  let here = $derived(page.url.pathname);
  let wait = $derived(ticket ? estimatedWaitMinutes(ticket.position, view.minutesPerCustomer, queue.serviceSlots) : 0);
  let called = $derived(ticket?.status === 'called' && !finalStatus);

  async function refresh() {
    try {
      const response = await fetch(`/api/queues/${queue.id}`);
      if (!response.ok) return;
      const next = (await response.json()) as PublicQueueView;
      view = next;
      if (next.myEntry) {
        const becameCalled = ticket?.status !== 'called' && next.myEntry.status === 'called';
        ticket = next.myEntry;
        if (becameCalled) notifyTurn();
      } else if (ticket && !finalStatus) {
        // Our ticket left the line: find out how it ended.
        const entry = await fetch(`/api/entries/${ticket.id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        finalStatus = entry?.entry?.status ?? 'left';
      }
    } catch {
      // Offline: keep the last state and try again on the next tick.
    }
  }

  function notifyTurn() {
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
  }

  onMount(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 5000);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  });

  async function join(event?: SubmitEvent) {
    event?.preventDefault();
    if (pending) return;
    message = '';
    if (!user) {
      nameError = name.trim() ? undefined : 'Enter your name so staff can call you.';
      if (nameError) { document.getElementById('guest-name')?.focus(); return; }
      if (!captchaToken) { message = 'Complete the captcha to continue.'; return; }
    }
    pending = true;
    try {
      const response = await fetch(`/api/queues/${queue.id}/join`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(user ? {} : { name: name.trim(), captchaToken })
      });
      if (!response.ok) {
        message = await apiErrorMessage(response, 'We couldn’t add you to the line. Please try again.');
        return;
      }
      finalStatus = null;
      await refresh();
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }

  async function leave() {
    if (!ticket) return;
    pending = true;
    message = '';
    try {
      const response = await fetch(`/api/entries/${ticket.id}`, { method: 'DELETE' });
      if (!response.ok) { message = await apiErrorMessage(response, 'We couldn’t remove you from the line.'); return; }
      finalStatus = 'left';
      await refresh();
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }

  function joinAgain() { ticket = null; finalStatus = null; captchaToken = ''; message = ''; }
</script>

<svelte:head><title>{called ? 'It’s your turn' : queue.name} | LineFlow</title></svelte:head>

<section class="mx-auto max-w-md">
  <header class="flex items-center gap-3">
    {#if view.organization.logo}<img src={view.organization.logo} alt="" class="size-12 rounded-control border border-line object-cover" />{/if}
    <div>
      <p class="text-sm text-muted">{view.organization.name}</p>
      <h1 class="text-2xl font-medium tracking-tight">{queue.name}</h1>
    </div>
  </header>

  {#if ticket && finalStatus}
    <!-- How the ticket ended -->
    <div class="mt-6 rounded-control border border-line bg-white p-6 text-center">
      <p class="text-sm text-muted">Ticket {ticket.ticketCode}</p>
      <h2 class="mt-2 text-2xl font-medium">{finalMessages[finalStatus]?.title ?? 'Your ticket ended'}</h2>
      <p class="mt-2 text-muted">{finalMessages[finalStatus]?.body ?? ''}</p>
      {#if queue.status === 'open' && finalStatus !== 'completed'}
        <Button class="mt-5 w-full" onclick={joinAgain}>Join again</Button>
      {/if}
    </div>
  {:else if ticket}
    <!-- Live ticket -->
    <div class={['mt-6 rounded-control bg-white p-6 text-center', called ? 'border-2 border-action' : 'border border-line']} aria-live="polite">
      <p class="text-sm text-muted">Ticket <strong class="text-ink tabular-nums">{ticket.ticketCode}</strong></p>
      {#if called}
        <h2 class="mt-3 text-4xl font-medium">It’s your turn</h2>
        <p class="mt-2 text-muted">Head to the counter now.</p>
      {:else}
        <p class="mt-3 text-6xl font-medium tabular-nums">{ticket.position ?? '—'}</p>
        <p class="mt-1">Your place in line</p>
        <p class="mt-3 text-sm text-muted">
          {#if ticket.position === 1}You’re next.{:else}{(ticket.position ?? 1) - 1} ahead of you · about {wait} min{/if}
        </p>
        {#if queue.status === 'paused'}<p class="mt-3 text-sm text-muted">The line is paused, but you keep your place.</p>{/if}
      {/if}
    </div>
    <p class="mt-3 text-center text-sm text-muted">Keep this page open. It updates on its own.</p>
    <div class="mt-4"><FormAlert {message} /></div>
    {#if !called}
      <Button variant="secondary" class="mt-4 w-full" loading={pending} loadingLabel="Leaving…" onclick={() => leaveDialog?.open()}>Leave the line</Button>
    {/if}
  {:else}
    <!-- Join -->
    <dl class="mt-6 grid grid-cols-2 gap-3">
      <div class="rounded-control border border-line bg-white p-4"><dt class="text-sm text-muted">Waiting</dt><dd class="text-2xl font-medium tabular-nums">{view.waitingCount}</dd></div>
      <div class="rounded-control border border-line bg-white p-4">
        <dt class="text-sm text-muted">Estimated wait</dt>
        <dd class="text-2xl font-medium tabular-nums">~{estimatedWaitMinutes(view.waitingCount + 1, view.minutesPerCustomer, queue.serviceSlots)} min</dd>
      </div>
    </dl>

    {#if queue.status === 'closed'}
      <p class="mt-6 rounded-control border border-line bg-white p-5">This line is closed.</p>
    {:else if queue.status === 'paused'}
      <p class="mt-6 rounded-control border border-line bg-white p-5">This line isn’t taking new people right now. Check back soon.</p>
    {:else if user}
      {#if queue.customerAccess === 'organization_email' && !emailAllowed}
        <p class="mt-6 rounded-control border border-amber-300 bg-amber-50 p-4 text-sm">This line is only for people with {domainList} email. You’re signed in as {user.email}.</p>
      {:else if (queue.customerAccess === 'verified_account' || queue.customerAccess === 'organization_email') && !user.emailVerified}
        <p class="mt-6 rounded-control border border-amber-300 bg-amber-50 p-4 text-sm">This line requires a verified email. Check your inbox for the verification link.</p>
      {:else}
        <div class="mt-6"><FormAlert {message} /></div>
        <Button class="mt-4 w-full" loading={pending} loadingLabel="Joining…" onclick={() => join()}>Join as {user.name || user.email}</Button>
      {/if}
    {:else if queue.customerAccess === 'guest'}
      <form novalidate class="mt-6 space-y-4" onsubmit={join}>
        <div>
          <TextField id="guest-name" label="Your name" autocomplete="given-name" bind:value={name} error={nameError}
            oninput={() => { nameError = undefined; message = ''; }} />
        </div>
        <Turnstile siteKey={page.data.turnstileSiteKey ?? null} bind:token={captchaToken} />
        <FormAlert {message} />
        <Button type="submit" class="w-full" loading={pending} loadingLabel="Joining…">Join the line</Button>
      </form>
      <p class="mt-4 text-center text-sm text-muted">Have an account? <a class="text-ink underline underline-offset-4" href={authLink('/login', here)}>Log in</a></p>
    {:else}
      <p class="mt-6 text-muted">
        {queue.customerAccess === 'organization_email' ? `This line is only for people with ${domainList} email.`
          : queue.customerAccess === 'verified_account' ? 'This line needs an account with a verified email.' : 'This line needs an account.'}
      </p>
      <div class="mt-4 grid gap-3">
        <a href={authLink('/login', here)} class="inline-flex min-h-11 items-center justify-center rounded-control bg-action px-4 font-medium text-white">Log in to join</a>
        <a href={authLink('/signup', here)} class="inline-flex min-h-11 items-center justify-center rounded-control border border-line bg-white px-4 font-medium">Create an account</a>
      </div>
    {/if}
  {/if}
</section>

<ConfirmDialog bind:this={leaveDialog} title="Leave the line?" message="You’ll lose your place." confirmLabel="Leave" onconfirm={leave} />
