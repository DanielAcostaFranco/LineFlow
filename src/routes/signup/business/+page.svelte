<script lang="ts">
  import { tick } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import PasswordRules from '#lib/components/PasswordRules.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import {
    apiErrorMessage, authErrorField, authErrorMessage, authLink, focusFirstError, networkErrorMessage, validateEmail,
    validateName, validateOrganizationName, validatePassword
  } from '#lib/client/auth-forms.ts';
  import { createFieldValidation } from '#lib/client/field-validation.svelte.ts';

  type Field = 'name' | 'email' | 'password' | 'organizationName';

  let { data } = $props();

  const detectedTimezone = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Denver'; } catch { return 'America/Denver'; }
  })();
  const timezones = (() => {
    try { return Intl.supportedValuesOf('timeZone'); } catch { return [detectedTimezone]; }
  })();

  let name = $state('');
  let email = $state('');
  let password = $state('');
  let organizationName = $state('');
  let timezone = $state(detectedTimezone);
  let message = $state('');
  let accountExists = $state(false);
  let pending = $state(false);
  // Becomes true once the account exists, so a failed organization step can be retried on its own.
  let hasAccount = $derived(data.account !== null);

  // Account fields only count while there is no account yet.
  const form = createFieldValidation<Field>({
    name: () => ({ value: name, error: hasAccount ? undefined : validateName(name) }),
    email: () => ({ value: email, error: hasAccount ? undefined : validateEmail(email) }),
    password: () => ({ value: password, error: hasAccount ? undefined : validatePassword(password, 'signup') }),
    organizationName: () => ({ value: organizationName, error: validateOrganizationName(organizationName) })
  });
  const fieldIds = { name: 'name', email: 'email', password: 'password', organizationName: 'organization-name' };

  function edited(field: Field) {
    message = '';
    accountExists = false;
    form.input(field);
  }

  function validate() {
    const ok = form.validateAll();
    if (!ok) focusFirstError(form.errors, fieldIds);
    return ok;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending || !validate()) return;
    message = '';
    accountExists = false;
    pending = true;
    try {
      if (!hasAccount) {
        const { error } = await authClient.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL: '/admin?verified=1' });
        if (error) {
          const field = authErrorField(error);
          if (field) {
            form.set(field, authErrorMessage(error, ''));
            await tick();
            document.getElementById(field)?.focus();
            return;
          }
          accountExists = error.code?.startsWith('USER_ALREADY_EXISTS') ?? false;
          message = accountExists
            ? 'An account already uses this email.'
            : authErrorMessage(error, 'We couldn’t create your account. Please try again.');
          return;
        }
        // Refresh `data.account` so a retry only creates the organization.
        await invalidateAll();
      }
      const response = await fetch('/api/organization', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: organizationName.trim(), timezone })
      });
      if (!response.ok) {
        message = await apiErrorMessage(response, 'Your account is ready, but we couldn’t create the organization. Please try again.');
        return;
      }
      await goto(resolve('/home'), { invalidateAll: true });
    } catch {
      message = networkErrorMessage();
    } finally {
      pending = false;
    }
  }
</script>

<svelte:head><title>Register your business | LineFlow</title></svelte:head>
<AuthCard
  title="Register your business"
  intro="Bring your lines online."
>
  <form novalidate class="mt-6 space-y-5" onsubmit={submit}>
    {#if hasAccount}
      <p class="rounded-control bg-sage p-3 text-sm">
        Signed in as <strong>{data.account?.email}</strong>
      </p>
    {:else}
      <fieldset class="space-y-5">
        <legend class="text-sm font-semibold uppercase tracking-wide text-muted">Account</legend>
        <div>
          <TextField id="name" label="Your name" autocomplete="name" bind:value={name} error={form.errors.name}
            oninput={() => edited('name')} onblur={() => form.blur('name')} />
        </div>
        <div>
          <TextField id="email" label="Work email" type="email" autocomplete="email" bind:value={email} error={form.errors.email}
            oninput={() => edited('email')} onblur={() => form.blur('email')} />
        </div>
        <div>
          <TextField id="password" label="Password" type="password" autocomplete="new-password" bind:value={password} error={form.errors.password}
            aria-describedby={password ? 'password-rules' : undefined} oninput={() => edited('password')} onblur={() => form.blur('password')} />
          {#if password}<PasswordRules {password} id="password-rules" />{/if}
        </div>
      </fieldset>
    {/if}

    <fieldset class="space-y-5">
      <legend class="text-sm font-semibold uppercase tracking-wide text-muted">Business</legend>
      <div>
        <TextField id="organization-name" label="Business name" autocomplete="organization" placeholder="e.g. Student Services" bind:value={organizationName} error={form.errors.organizationName}
          oninput={() => edited('organizationName')} onblur={() => form.blur('organizationName')} />
      </div>
      <div>
        <label for="timezone" class="block text-sm font-medium">Time zone</label>
        <select id="timezone" bind:value={timezone} class="mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3 py-2">
          {#each timezones as zone (zone)}<option value={zone}>{zone.replaceAll('_', ' ')}</option>{/each}
        </select>
      </div>
    </fieldset>

    <FormAlert {message}>
      {#if accountExists}<a class="underline underline-offset-4" href={authLink('/login', '/signup/business', email)}>Log in instead</a>{/if}
    </FormAlert>
    <Button type="submit" class="w-full" loading={pending} loadingLabel="Setting up…">
      {hasAccount ? 'Create business' : 'Get started'}
    </Button>
  </form>

  {#snippet footer()}
    {#if !hasAccount}
      <p>Already have an account? <a class="underline underline-offset-4" href={authLink('/login', '/signup/business')}>Log in</a></p>
      <p class="text-muted">Just joining a line? <a class="text-ink underline underline-offset-4" href={resolve('/signup')}>Sign up here</a></p>
    {/if}
  {/snippet}
</AuthCard>
