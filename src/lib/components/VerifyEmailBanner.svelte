<script lang="ts">
  import { page } from '$app/state';
  import { authClient } from '#lib/client/auth.ts';
  import { authErrorMessage, networkErrorMessage } from '#lib/client/auth-forms.ts';

  /** Shown to admins and hosts until they verify; actions that change anything are blocked until then. */
  let { email }: { email: string } = $props();
  let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  let message = $state('');

  async function resend() {
    status = 'sending';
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
</script>

<div role="status" class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-control border border-amber-300 bg-amber-50 p-4 text-sm">
  <p>
    <strong class="font-medium">Verify your email.</strong>
    We sent a link to <span class="break-all">{email}</span>. Not there? Check your spam folder.
    {#if status === 'sent'}New link sent.{:else if status === 'error'}<span class="text-red-800">{message}</span>{/if}
  </p>
  <button type="button" class="min-h-11 shrink-0 underline underline-offset-4 disabled:opacity-50" onclick={resend} disabled={status === 'sending'}>
    {status === 'sending' ? 'Sending…' : 'Resend link'}
  </button>
</div>
