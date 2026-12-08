<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import Turnstile from '#lib/components/Turnstile.svelte';
  import { apiErrorMessage, authLink, networkErrorMessage } from '#lib/client/auth-forms.ts';
  import { authClient } from '#lib/client/auth.ts';
  import { soundReady, unlockSound } from '#lib/client/sound.ts';
  import { alertTurn, allowScreenOff, keepScreenOn, notificationsSupported, requestNotifications, turnChange } from '#lib/client/turn-alerts.ts';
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
  // Staff pressed "Start serving": they're at the counter now, no need to keep calling them.
  let beingServed = $derived(called && !!ticket?.serviceStartedAt);
  let isNext = $derived(ticket?.status === 'waiting' && ticket.position === 1 && !finalStatus);
  let following = $derived(!!ticket && !finalStatus);

  // Alerts: sound needs one tap first (iPhone rule); notifications need permission.
  let soundOn = $state(false);
  let notifyState = $state<NotificationPermission | 'unsupported'>('unsupported');
  let repeat: ReturnType<typeof setInterval> | undefined;

  async function enableSound() {
    soundOn = await unlockSound();
  }

  async function enableNotifications() {
    notifyState = await requestNotifications();
  }

  function stopRepeating() {
    clearInterval(repeat);
    repeat = undefined;
  }

  function announce(change: 'next' | 'called', entry: CustomerEntry) {
    void alertTurn(change, { queueName: queue.name, ticketCode: entry.ticketCode, url: here });
    if (change === 'called') {
      // Repeat twice more in case they didn't hear it; any tap stops it.
      stopRepeating();
      let left = 2;
      repeat = setInterval(() => {
        if (!called || beingServed || left-- <= 0) return stopRepeating();
        void alertTurn('called', { queueName: queue.name, ticketCode: entry.ticketCode, url: here });
      }, 8000);
    }
  }

  // Keep the screen on while they're in line, so the page is still running when it's their turn.
  $effect(() => {
    if (following) keepScreenOn();
    else allowScreenOff();
  });

  async function refresh() {
    try {
      const response = await fetch(`/api/queues/${queue.id}?view=customer`);
      if (!response.ok) return;
      const next = (await response.json()) as PublicQueueView;
      view = next;
      if (next.myEntry) {
        const change = finalStatus ? null : turnChange(ticket, next.myEntry);
        ticket = next.myEntry;
        if (change) announce(change, next.myEntry);
      } else if (ticket && !finalStatus) {
        // Our ticket left the line: find out how it ended.
        const entry = await fetch(`/api/entries/${ticket.id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        finalStatus = entry?.entry?.status ?? 'left';
        rated = !!entry?.entry?.rating;
      }
    } catch {
      // Offline: keep the last state and try again on the next tick.
    }
  }

  onMount(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 5000);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      refresh();
      if (following) keepScreenOn();
      soundOn = soundReady();
    };
    // Any tap turns sound on and stops a repeating "your turn" alert.
    const onTap = () => { stopRepeating(); void enableSound(); };
    notifyState = notificationsSupported() ? Notification.permission : 'unsupported';
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pointerdown', onTap);
    window.addEventListener('keydown', onTap);
    return () => {
      clearInterval(timer);
      stopRepeating();
      allowScreenOff();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', onTap);
      window.removeEventListener('keydown', onTap);
    };
  });

  async function join(event?: SubmitEvent) {
    event?.preventDefault();
    if (pending) return;
    message = '';
    void enableSound();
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

  // ---- Rating a finished visit ----
  let rated = $state(false);
  let stars = $state(0);
  let comment = $state('');
  let ratingMessage = $state('');
  let sendingRating = $state(false);
  const starLabels = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

  async function sendRating(event: SubmitEvent) {
    event.preventDefault();
    if (!ticket || sendingRating) return;
    if (!stars) { ratingMessage = 'Choose from 1 to 5 stars.'; return; }
    sendingRating = true;
    ratingMessage = '';
    try {
      const response = await fetch(`/api/entries/${ticket.id}/rating`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(comment.trim() ? { stars, comment: comment.trim() } : { stars })
      });
      if (response.ok || response.status === 409) { rated = true; return; }
      ratingMessage = await apiErrorMessage(response, 'We couldn’t send your rating. Please try again.');
    } catch {
      ratingMessage = networkErrorMessage();
    } finally {
      sendingRating = false;
    }
  }

  // This page hides LineFlow's menu (it wears the business's brand), so it offers its own way
  // to sign out and come back with another account, e.g. one with the right email domain.
  let switching = $state(false);
  async function switchAccount() {
    if (switching) return;
    switching = true;
    message = '';
    try {
      const { error } = await authClient.signOut();
      if (error) { message = 'We couldn’t sign you out. Please try again.'; return; }
      await goto(authLink('/login', here), { invalidateAll: true });
    } catch {
      message = networkErrorMessage();
    } finally {
      switching = false;
    }
  }

  function joinAgain() { ticket = null; finalStatus = null; rated = false; stars = 0; comment = ''; captchaToken = ''; message = ''; }
</script>

<svelte:head><title>{beingServed ? 'You’re being served' : called ? '🔔 It’s your turn' : isNext ? 'You’re next' : queue.name} | {view.organization.name || 'LineFlow'}</title></svelte:head>

<section class="mx-auto max-w-md">
  <header class="flex items-center gap-3">
    {#if view.organization.logo}<img src={view.organization.logo} alt="" class="h-14 w-auto max-w-48 shrink-0 object-contain" />
    {:else}<span aria-hidden="true" class="grid size-14 place-items-center rounded-control bg-action text-xl font-medium text-white">{view.organization.name.trim()[0]?.toUpperCase()}</span>{/if}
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
    {#if finalStatus === 'completed'}
      <div class="mt-4 rounded-control border border-line bg-white p-6">
        {#if rated}
          <p role="status" class="text-center font-medium">Thanks for your feedback!</p>
        {:else}
          <form novalidate onsubmit={sendRating} class="space-y-4">
            <fieldset>
              <legend class="w-full text-center font-medium">How was your visit?</legend>
              <div class="mt-3 flex justify-center gap-1">
                {#each starLabels as label, i (label)}
                  <label class="cursor-pointer rounded-control p-1 has-focus-visible:outline-2 has-focus-visible:outline-action">
                    <input type="radio" name="stars" value={i + 1} bind:group={stars} class="sr-only" onchange={() => (ratingMessage = '')} />
                    <svg aria-hidden="true" viewBox="0 0 24 24" class={['size-10 transition-colors', i < stars ? 'fill-action text-action' : 'fill-transparent text-line']}
                      stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
                      <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
                    </svg>
                    <span class="sr-only">{i + 1} {i === 0 ? 'star' : 'stars'}: {label}</span>
                  </label>
                {/each}
              </div>
              <p class="mt-1 h-5 text-center text-sm text-muted" aria-hidden="true">{stars ? starLabels[stars - 1] : ''}</p>
            </fieldset>
            <div>
              <label for="rating-comment" class="text-sm font-medium">Anything you’d like to add? <span class="font-normal text-muted">(optional)</span></label>
              <textarea id="rating-comment" bind:value={comment} maxlength="500" rows="3"
                class="mt-1 w-full rounded-control border border-line bg-white p-3"></textarea>
            </div>
            <FormAlert message={ratingMessage} />
            <Button type="submit" class="w-full" loading={sendingRating} loadingLabel="Sending…">Send rating</Button>
          </form>
        {/if}
      </div>
    {/if}
  {:else if ticket}
    <!-- Live ticket -->
    <div class={['mt-6 rounded-control p-6 text-center', beingServed ? 'border-2 border-action bg-sage' : called ? 'border-2 border-action bg-action text-white' : isNext ? 'border-2 border-action bg-sage' : 'border border-line bg-white']} aria-live="polite">
      <p class={['text-sm', called && !beingServed ? 'text-white/80' : 'text-muted']}>Ticket <strong class={['tabular-nums', called && !beingServed ? 'text-white' : 'text-ink']}>{ticket.ticketCode}</strong></p>
      {#if beingServed}
        <h2 class="mt-3 text-4xl font-medium">You’re being served</h2>
        <p class="mt-2 text-muted">Thanks for your patience. This page will update when you’re all set.</p>
      {:else if called}
        <h2 class="mt-3 text-4xl font-medium">It’s your turn</h2>
        <p class="mt-2 text-white/80">Head to the counter now.</p>
      {:else}
        <p class="mt-3 text-6xl font-medium tabular-nums">{ticket.position ?? '—'}</p>
        <p class="mt-1">Your place in line</p>
        <p class="mt-3 text-sm text-muted">
          {#if ticket.position === 1}<strong class="text-ink">You’re next. Get ready.</strong>{:else}{(ticket.position ?? 1) - 1} ahead of you · about {wait} min{/if}
        </p>
        {#if queue.status === 'paused'}<p class="mt-3 text-sm text-muted">The line is paused, but you keep your place.</p>{/if}
      {/if}
    </div>
    {#if !called}
      <p class="mt-3 text-center text-sm text-muted">Keep this page open with your volume up. We’ll play a sound when you’re next and when it’s your turn.</p>
      <div class="mt-3 flex flex-wrap justify-center gap-2">
        {#if !soundOn}
          <Button variant="secondary" onclick={enableSound}>Turn on sound alerts</Button>
        {/if}
        {#if notifyState === 'default'}
          <Button variant="secondary" onclick={enableNotifications}>Also notify me</Button>
        {/if}
      </div>
      {#if soundOn}<p class="mt-2 text-center text-sm text-muted">Sound alerts are on.</p>{/if}
    {/if}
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
        <div class="mt-4"><FormAlert {message} /></div>
        <Button class="mt-4 w-full" loading={switching} loadingLabel="Signing out…" onclick={switchAccount}>Use another account</Button>
      {:else if (queue.customerAccess === 'verified_account' || queue.customerAccess === 'organization_email') && !user.emailVerified}
        <p class="mt-6 rounded-control border border-amber-300 bg-amber-50 p-4 text-sm">This line requires a verified email. Check your inbox for the verification link. Not there? Check your spam folder.</p>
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
    <!-- The "Use another account" button already covers a signed-in user with the wrong email domain. -->
    {#if user && !(queue.status === 'open' && queue.customerAccess === 'organization_email' && !emailAllowed)}
      <p class="mt-4 text-center text-sm text-muted">
        Signed in as {user.email}. Not you?
        <button type="button" class="min-h-11 text-ink underline underline-offset-4 disabled:opacity-50" disabled={switching} onclick={switchAccount}>
          {switching ? 'Signing out…' : 'Switch account'}</button>
      </p>
    {/if}
  {/if}
</section>

<ConfirmDialog bind:this={leaveDialog} title="Leave the line?" message="You’ll lose your place." confirmLabel="Leave" onconfirm={leave} />
