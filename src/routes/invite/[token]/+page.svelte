<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import Button from '#lib/components/Button.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import { apiErrorMessage, authLink } from '#lib/client/auth-forms.ts';

  let { data } = $props();
  let pending = $state(false);
  let message = $state('');

  let here = $derived(page.url.pathname);
  let roleLabel = $derived(data.invitation?.role === 'admin' ? 'an admin' : 'a host');

  async function accept() {
    pending = true;
    message = '';
    try {
      const response = await fetch(`/api/invitations/${encodeURIComponent(page.params.token ?? '')}`, { method: 'POST' });
      if (!response.ok) {
        message = await apiErrorMessage(response, 'We couldn’t accept this invitation. Please try again.');
        return;
      }
      await goto(resolve('/home'), { invalidateAll: true });
    } catch {
      message = 'We couldn’t accept this invitation. Check your connection and try again.';
    } finally {
      pending = false;
    }
  }

  async function switchAccount() {
    pending = true;
    try {
      await authClient.signOut();
      await goto(authLink('/login', here, data.invitation?.email), { invalidateAll: true });
    } finally {
      pending = false;
    }
  }
</script>

<svelte:head><title>Invitation | LineFlow</title></svelte:head>

{#if !data.invitation}
  <AuthCard title="This invitation can’t be used" intro={data.problem?.message}>
    <p class="mt-4 text-sm text-muted">Ask your admin for a new link.</p>
    {#snippet footer()}
      <p><a class="underline underline-offset-4" href={resolve(data.signedInEmail ? '/home' : '/login')}>{data.signedInEmail ? 'Go to my home page' : 'Log in'}</a></p>
    {/snippet}
  </AuthCard>
{:else}
  <AuthCard title={`Join ${data.invitation.organizationName}`} intro={`You’ve been invited as ${roleLabel}.`}>
    <dl class="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-control bg-sage p-4 text-sm">
      <dt class="text-muted">Email</dt><dd class="break-all font-medium">{data.invitation.email}</dd>
      <dt class="text-muted">Role</dt><dd class="font-medium capitalize">{data.invitation.role}</dd>
      <dt class="text-muted">Expires</dt><dd>{new Date(data.invitation.expiresAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</dd>
    </dl>

    {#if !data.signedInEmail}
            <div class="mt-4 grid gap-3">
        <a href={authLink('/signup', here, data.invitation.email)} class="inline-flex min-h-11 items-center justify-center rounded-control border border-action bg-action px-4 font-medium text-white">Create account</a>
        <a href={authLink('/login', here, data.invitation.email)} class="inline-flex min-h-11 items-center justify-center rounded-control border border-line bg-white px-4 font-medium">Log in</a>
      </div>
    {:else if !data.invitation.emailMatches}
      <p role="alert" class="mt-5 rounded-control border border-amber-300 bg-amber-50 p-3 text-sm">
        This invitation is for <strong class="break-all">{data.invitation.email}</strong>.
      </p>
      <Button class="mt-4 w-full" onclick={switchAccount} loading={pending} loadingLabel="Switching…">Switch account</Button>
    {:else if data.alreadyInOrganization}
      <p role="alert" class="mt-5 rounded-control border border-amber-300 bg-amber-50 p-3 text-sm">
        You’re already part of an organization.
      </p>
    {:else}
      {#if message}<p role="alert" class="mt-5 rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-800">{message}</p>{/if}
      <Button class="mt-5 w-full" onclick={accept} loading={pending} loadingLabel="Joining…">Accept invitation</Button>
    {/if}
  </AuthCard>
{/if}
