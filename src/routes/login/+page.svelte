<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import GoogleSignIn from '#lib/components/GoogleSignIn.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import {
    authErrorField, authErrorMessage, authLink, focusFirstError, networkErrorMessage, validateEmail, validatePassword
  } from '#lib/client/auth-forms.ts';
  import { createFieldValidation } from '#lib/client/field-validation.svelte.ts';
  import { homeUrl, oauthErrorMessage } from '#lib/client/oauth.ts';

  let { data } = $props();
  let email = $state(page.url.searchParams.get('email') ?? '');
  let password = $state('');
  let message = $state('');
  let pending = $state(false);
  let oauthError = $derived(oauthErrorMessage(page.url.searchParams.get('error')));
  let redirectTo = $derived(page.url.searchParams.get('redirectTo'));
  let invited = $derived(redirectTo?.startsWith('/invite/') ?? false);
  let passwordReset = $derived(page.url.searchParams.has('reset'));

  const form = createFieldValidation({
    email: () => ({ value: email, error: validateEmail(email) }),
    password: () => ({ value: password, error: validatePassword(password, 'login') })
  });

  function edited(field: 'email' | 'password') {
    message = '';
    form.input(field);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    message = '';
    if (!form.validateAll()) {
      focusFirstError(form.errors, { email: 'email', password: 'password' });
      return;
    }
    pending = true;
    try {
      const { error } = await authClient.signIn.email({ email: email.trim(), password });
      if (error) {
        const field = authErrorField(error);
        if (field) {
          form.set(field, authErrorMessage(error, ''));
          await tick();
          document.getElementById(field)?.focus();
          return;
        }
        message = authErrorMessage(error, 'We couldn’t log you in. Please try again.');
        if (error.code === 'INVALID_EMAIL_OR_PASSWORD') {
          // Keep the email, clear the password and put the cursor back there.
          password = '';
          await tick();
          document.getElementById('password')?.focus();
        }
        return;
      }
      // /home sends each role to its own area (admin, host or customer).
      await goto(homeUrl(page.url), { invalidateAll: true });
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }
</script>

<svelte:head><title>Log in | LineFlow</title></svelte:head>
<AuthCard title="Log in" intro={invited ? 'Log in to accept your invitation.' : 'Welcome back.'}>
  {#if passwordReset}
    <p role="status" class="mt-4 rounded-control border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">Your password was changed. Log in with your new password.</p>
  {/if}
  <FormAlert message={oauthError} />
  <form novalidate class="mt-6 space-y-5" onsubmit={submit}>
    <div>
      <TextField id="email" label="Email address" type="email" autocomplete="email" bind:value={email} error={form.errors.email}
        oninput={() => edited('email')} onblur={() => form.blur('email')} />
    </div>
    <div>
      <TextField id="password" label="Password" type="password" autocomplete="current-password" bind:value={password} error={form.errors.password}
        oninput={() => edited('password')} onblur={() => form.blur('password')} />
      <p class="mt-2 text-right text-sm"><a class="underline underline-offset-4" href={authLink('/forgot-password', null, email.trim() || null)}>Forgot password?</a></p>
    </div>
    <FormAlert {message} />
    <Button type="submit" class="w-full" loading={pending} loadingLabel="Logging in…">Log in</Button>
  </form>
  {#if data.googleAuthEnabled}<GoogleSignIn errorCallbackURL={resolve('/login')} />{/if}

  {#snippet footer()}
    <p>New to LineFlow? <a class="underline underline-offset-4" href={authLink('/signup', redirectTo, email || null)}>Create an account</a></p>
    {#if !invited}
      <p class="text-muted">Have a business? <a class="text-ink underline underline-offset-4" href={resolve('/signup/business')}>Register it</a></p>
    {/if}
  {/snippet}
</AuthCard>
