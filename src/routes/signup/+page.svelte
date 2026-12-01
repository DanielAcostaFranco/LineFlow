<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import PasswordRules from '#lib/components/PasswordRules.svelte';
  import GoogleSignIn from '#lib/components/GoogleSignIn.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import {
    authErrorField, authErrorMessage, authLink, focusFirstError, networkErrorMessage, validateEmail, validateName,
    validatePassword
  } from '#lib/client/auth-forms.ts';
  import { createFieldValidation } from '#lib/client/field-validation.svelte.ts';
  import { homeUrl, oauthErrorMessage } from '#lib/client/oauth.ts';

  type Field = 'name' | 'email' | 'password';

  let { data } = $props();
  let name = $state('');
  let email = $state(page.url.searchParams.get('email') ?? '');
  let password = $state('');
  let message = $state('');
  let accountExists = $state(false);
  let pending = $state(false);
  let oauthError = $derived(oauthErrorMessage(page.url.searchParams.get('error')));
  let redirectTo = $derived(page.url.searchParams.get('redirectTo'));
  let invited = $derived(redirectTo?.startsWith('/invite/') ?? false);

  const form = createFieldValidation<Field>({
    name: () => ({ value: name, error: validateName(name) }),
    email: () => ({ value: email, error: validateEmail(email) }),
    password: () => ({ value: password, error: validatePassword(password, 'signup') })
  });

  function edited(field: Field) {
    message = '';
    accountExists = false;
    form.input(field);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    message = '';
    accountExists = false;
    if (!form.validateAll()) {
      focusFirstError(form.errors, { name: 'name', email: 'email', password: 'password' });
      return;
    }
    pending = true;
    try {
      // The verification link brings them back through /home (their dashboard) with a confirmation.
      const { error } = await authClient.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL: '/home?verified=1' });
      if (error) {
        const field = authErrorField(error);
        if (field) {
          form.set(field, authErrorMessage(error, ''));
          await tick();
          document.getElementById(field)?.focus();
          return;
        }
        accountExists = error.code?.startsWith('USER_ALREADY_EXISTS') ?? false;
        message = authErrorMessage(error, 'We couldn’t create your account. Please try again.');
        return;
      }
      await goto(homeUrl(page.url), { invalidateAll: true });
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }
</script>

<svelte:head><title>Create an account | LineFlow</title></svelte:head>
<AuthCard title="Create an account" intro={invited ? 'Use the email your invitation was sent to.' : 'Skip the wait.'}>
  <FormAlert message={oauthError} />
  <form novalidate class="mt-6 space-y-5" onsubmit={submit}>
    <div>
      <TextField id="name" label="Your name" autocomplete="name" bind:value={name} error={form.errors.name}
        oninput={() => edited('name')} onblur={() => form.blur('name')} />
    </div>
    <div>
      <TextField id="email" label="Email address" type="email" autocomplete="email" bind:value={email} error={form.errors.email}
        oninput={() => edited('email')} onblur={() => form.blur('email')} />
    </div>
    <div>
      <TextField id="password" label="Password" type="password" autocomplete="new-password" bind:value={password} error={form.errors.password}
        aria-describedby={password ? 'password-rules' : undefined} oninput={() => edited('password')} onblur={() => form.blur('password')} />
      {#if password}<PasswordRules {password} id="password-rules" />{/if}
    </div>
    <FormAlert {message}>
      {#if accountExists}<a class="underline underline-offset-4" href={authLink('/login', redirectTo, email)}>Log in instead</a>{/if}
    </FormAlert>
    <Button type="submit" class="w-full" loading={pending} loadingLabel="Creating account…">Create account</Button>
  </form>
  {#if data.googleAuthEnabled}<GoogleSignIn errorCallbackURL={resolve('/signup')} />{/if}

  {#snippet footer()}
    <p>Already have an account? <a class="underline underline-offset-4" href={authLink('/login', redirectTo, email || null)}>Log in</a></p>
    {#if !invited}
      <p class="text-muted">Have a business? <a class="text-ink underline underline-offset-4" href={resolve('/signup/business')}>Register it</a></p>
    {/if}
  {/snippet}
</AuthCard>
