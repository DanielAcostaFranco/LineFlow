<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { authClient } from '#lib/client/auth.ts';
  import { authErrorMessage, networkErrorMessage } from '#lib/client/auth-forms.ts';

  /**
   * Shown until the email is verified; actions that change anything are blocked until then.
   * People often open the link on another device (their phone), so this page checks on its
   * own: every few seconds while visible, and right away when the tab gets focus again.
   */
  let { email }: { email: string } = $props();
  const POLL_MS = 5_000;

  let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  let message = $state('');
  let checking = $state(false);
  let notYet = $state(false);

  async function resend() {
    status = 'sending';
    notYet = false;
    try {
      const { error } = await authClient.sendVerificationEmail({ email, callbackURL: `${page.url.pathname}?verified=1` });
      if (error) {
        status = 'error';
        message = authErrorMessage(error, 'We couldn’t send the email. Please try again.');
        return;
      }
      status = 'sent';
    } catch {
      status = 'error';
      message = networkErrorMessage();
    }
  }

  /** Asks the server whether the email is verified now; if so, reloads the page data. */
  async function isVerified(): Promise<boolean> {
    const { data } = await authClient.getSession({ query: { disableCookieCache: true } });
    if (!data?.user?.emailVerified) return false;
    const url = new URL(page.url.href);
    url.searchParams.set('verified', '1');
    // Re-runs the loaders: the banner goes away, "Email verified" shows, and blocked actions work.
    await goto(url, { replace: true, refreshAll: true, reset: false });
    return true;
  }

  async function checkNow() {
    checking = true;
    notYet = false;
    try {
      notYet = !(await isVerified());
    } catch {
      status = 'error';
      message = networkErrorMessage();
    } finally {
      checking = false;
    }
  }

  $effect(() => {
    let stopped = false;
    const check = () => {
      if (stopped || checking || document.visibilityState !== 'visible') return;
      isVerified().then((done) => { if (done) stopped = true; }).catch((error) => console.warn('Verification check failed', error));
    };
    const timer = setInterval(check, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  });
</script>

<div role="status" class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-control border border-amber-300 bg-amber-50 p-4 text-sm">
  <p>
    <strong class="font-medium">Verify your email.</strong>
    We sent a link to <span class="break-all">{email}</span>. Not there? Check your spam folder.
    {#if notYet}<span class="text-red-800">Not verified yet. Open the link in the email, then try again.</span>
    {:else if status === 'sent'}New link sent.{:else if status === 'error'}<span class="text-red-800">{message}</span>{/if}
  </p>
  <div class="flex shrink-0 flex-wrap gap-x-4">
    <button type="button" class="min-h-11 underline underline-offset-4 disabled:opacity-50" onclick={checkNow} disabled={checking}>
      {checking ? 'Checking…' : 'I verified my email'}
    </button>
    <button type="button" class="min-h-11 underline underline-offset-4 disabled:opacity-50" onclick={resend} disabled={status === 'sending'}>
      {status === 'sending' ? 'Sending…' : 'Resend link'}
    </button>
  </div>
</div>
