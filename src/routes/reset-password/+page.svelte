<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import PasswordRules from '#lib/components/PasswordRules.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import { authErrorField, authErrorMessage, focusFirstError, networkErrorMessage, validatePassword } from '#lib/client/auth-forms.ts';
  import { createFieldValidation } from '#lib/client/field-validation.svelte.ts';

  // The emailed link goes through /api/auth/reset-password/{token}, which lands here with
  // ?token=… when it's valid or ?error=INVALID_TOKEN when it isn't (expired or already used).
  const token = page.url.searchParams.get('token') ?? '';
  let linkInvalid = $state(!token || page.url.searchParams.has('error'));
  let password = $state('');
  let confirm = $state('');
  let message = $state('');
  let pending = $state(false);

  const form = createFieldValidation({
    password: () => ({ value: password, error: validatePassword(password, 'signup') }),
    confirm: () => ({
      value: confirm,
      error: !confirm ? 'Type the new password again.' : confirm !== password ? 'The passwords don’t match.' : undefined
    })
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    message = '';
    if (!form.validateAll()) {
      focusFirstError(form.errors, { password: 'password', confirm: 'confirm' });
      return;
    }
    pending = true;
    try {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (error) {
        if (error.code === 'INVALID_TOKEN') {
          linkInvalid = true;
          return;
        }
        if (authErrorField(error) === 'password') {
          form.set('password', authErrorMessage(error, ''));
          await tick();
          document.getElementById('password')?.focus();
          return;
        }
        message = authErrorMessage(error, 'We couldn’t change your password. Please try again.');
        return;
      }
      // Every other session was signed out; log in with the new password.
      await goto(`${resolve('/login')}?reset=1`, { replace: true });
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }
</script>

<svelte:head><title>Choose a new password | LineFlow</title></svelte:head>
{#if linkInvalid}
  <AuthCard title="This link doesn’t work anymore" intro="Reset links expire after 1 hour and work only once. Ask for a new one and use the latest email.">
    <a class="mt-6 flex min-h-11 w-full items-center justify-center rounded-control border border-action bg-action px-4 py-2 font-medium text-white" href={resolve('/forgot-password')}>Send a new link</a>
    {#snippet footer()}
      <p><a class="underline underline-offset-4" href={resolve('/login')}>Back to log in</a></p>
    {/snippet}
  </AuthCard>
{:else}
  <AuthCard title="Choose a new password" intro="You’ll be signed out everywhere else, then you can log in with it.">
    <form novalidate class="mt-6 space-y-5" onsubmit={submit}>
      <div>
        <TextField id="password" label="New password" type="password" autocomplete="new-password" bind:value={password} error={form.errors.password}
          aria-describedby={password ? 'password-rules' : undefined}
          oninput={() => { message = ''; form.input('password'); if (confirm) form.input('confirm'); }} onblur={() => form.blur('password')} />
        {#if password}<PasswordRules {password} id="password-rules" />{/if}
      </div>
      <div>
        <TextField id="confirm" label="Confirm new password" type="password" autocomplete="new-password" bind:value={confirm} error={form.errors.confirm}
          oninput={() => { message = ''; form.input('confirm'); }} onblur={() => form.blur('confirm')} />
      </div>
      <FormAlert {message} />
      <Button type="submit" class="w-full" loading={pending} loadingLabel="Saving…">Save new password</Button>
    </form>
    {#snippet footer()}
      <p><a class="underline underline-offset-4" href={resolve('/login')}>Back to log in</a></p>
    {/snippet}
  </AuthCard>
{/if}
