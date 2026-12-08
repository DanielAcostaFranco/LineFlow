<script lang="ts">
  import { tick } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import { authErrorMessage, authLink, networkErrorMessage, validateEmail } from '#lib/client/auth-forms.ts';
  import { createFieldValidation } from '#lib/client/field-validation.svelte.ts';

  let email = $state(page.url.searchParams.get('email') ?? '');
  let message = $state('');
  let pending = $state(false);
  /** The address the link was sent to; switches the card to "check your email". */
  let sentTo = $state('');

  const form = createFieldValidation({
    email: () => ({ value: email, error: validateEmail(email) })
  });

  async function submit(event?: SubmitEvent) {
    event?.preventDefault();
    if (pending) return;
    message = '';
    if (!form.validateAll()) {
      document.getElementById('email')?.focus();
      return;
    }
    pending = true;
    try {
      // Same answer whether or not the account exists, so this page can't be used to find accounts.
      const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: '/reset-password' });
      if (error) {
        message = authErrorMessage(error, 'We couldn’t send the link. Please try again.');
        return;
      }
      sentTo = email.trim();
      await tick();
      document.getElementById('sent-heading')?.focus();
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }
</script>

<svelte:head><title>Forgot password | LineFlow</title></svelte:head>
{#if sentTo}
  <AuthCard title="Check your email">
    <div role="status" class="mt-4 space-y-3 text-sm">
      <p id="sent-heading" tabindex="-1" class="outline-none">
        If an account exists for <strong class="break-all">{sentTo}</strong>, we sent it a link to choose a new password.
        The link expires in 1 hour.
      </p>
      <p class="text-muted">Not there? Check your spam folder.</p>
    </div>
    <FormAlert {message} />
    <div class="mt-6 flex flex-wrap gap-3">
      <Button variant="secondary" loading={pending} loadingLabel="Sending…" onclick={() => submit()}>Send it again</Button>
      <Button variant="secondary" onclick={() => { sentTo = ''; message = ''; }}>Use another email</Button>
    </div>
    {#snippet footer()}
      <p><a class="underline underline-offset-4" href={authLink('/login', null, sentTo)}>Back to log in</a></p>
    {/snippet}
  </AuthCard>
{:else}
  <AuthCard title="Forgot your password?" intro="Enter your account’s email and we’ll send you a link to choose a new one.">
    <form novalidate class="mt-6 space-y-5" onsubmit={submit}>
      <div>
        <TextField id="email" label="Email address" type="email" autocomplete="email" bind:value={email} error={form.errors.email}
          oninput={() => { message = ''; form.input('email'); }} onblur={() => form.blur('email')} />
      </div>
      <FormAlert {message} />
      <Button type="submit" class="w-full" loading={pending} loadingLabel="Sending…">Send reset link</Button>
    </form>
    {#snippet footer()}
      <p>Remembered it? <a class="underline underline-offset-4" href={authLink('/login', null, email.trim() || null)}>Log in</a></p>
      <p class="text-muted">Signed up with Google? <a class="text-ink underline underline-offset-4" href={resolve('/login')}>Continue with Google</a> instead.</p>
    {/snippet}
  </AuthCard>
{/if}
