<script lang="ts">
  import { tick } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import ImagePicker from '#lib/components/ImagePicker.svelte';
  import PasswordRules from '#lib/components/PasswordRules.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { authClient } from '#lib/client/auth.ts';
  import { apiErrorMessage, authErrorMessage, networkErrorMessage, validateName, validatePassword } from '#lib/client/auth-forms.ts';
  import { oauthErrorMessage } from '#lib/client/oauth.ts';

  let { data } = $props();

  const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
  const section = 'rounded-control border border-line bg-white p-6';

  // ---- Profile ----
  // The field starts from the saved name and is then edited locally.
  // svelte-ignore state_referenced_locally
  let name = $state(data.profile.name);
  let nameError = $state<string | undefined>();
  let nameStatus = $state('');
  let savingName = $state(false);

  async function saveName(event: SubmitEvent) {
    event.preventDefault();
    nameStatus = '';
    nameError = validateName(name);
    if (nameError) return;
    savingName = true;
    try {
      const { error } = await authClient.updateUser({ name: name.trim() });
      if (error) nameError = authErrorMessage(error, 'We couldn’t save your name.');
      else { nameStatus = 'Saved.'; await invalidateAll(); }
    } catch {
      nameError = networkErrorMessage();
    } finally {
      savingName = false;
    }
  }

  async function saveImage(image: string | null): Promise<string | null> {
    try {
      const { error } = await authClient.updateUser({ image });
      if (error) return authErrorMessage(error, 'We couldn’t save that photo.');
      await invalidateAll();
      return null;
    } catch {
      return networkErrorMessage();
    }
  }

  // ---- Password ----
  let currentPassword = $state('');
  let newPassword = $state('');
  let signOutOthers = $state(true);
  let passwordErrors = $state<{ current?: string; next?: string }>({});
  let passwordMessage = $state('');
  let passwordStatus = $state('');
  let savingPassword = $state(false);

  async function changePassword(event: SubmitEvent) {
    event.preventDefault();
    passwordMessage = '';
    passwordStatus = '';
    passwordErrors = {
      current: currentPassword ? undefined : 'Enter your current password.',
      next: validatePassword(newPassword, 'signup')
    };
    if (passwordErrors.current || passwordErrors.next) return;
    savingPassword = true;
    try {
      const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: signOutOthers });
      if (error) {
        if (error.code === 'INVALID_PASSWORD') {
          passwordErrors = { current: authErrorMessage(error, '') };
          currentPassword = '';
          await tick();
          document.getElementById('current-password')?.focus();
        } else if (error.code === 'PASSWORD_TOO_WEAK') {
          passwordErrors = { next: authErrorMessage(error, '') };
        } else {
          passwordMessage = authErrorMessage(error, 'We couldn’t change your password.');
        }
        return;
      }
      currentPassword = '';
      newPassword = '';
      passwordStatus = signOutOthers ? 'Password changed. Other devices were logged out.' : 'Password changed.';
    } catch {
      passwordMessage = networkErrorMessage();
    } finally {
      savingPassword = false;
    }
  }

  // ---- Google ----
  let linking = $state(false);
  let linkMessage = $state('');
  let oauthError = $derived(oauthErrorMessage(page.url.searchParams.get('error')));

  async function connectGoogle() {
    linking = true;
    linkMessage = '';
    try {
      const { error } = await authClient.linkSocial({
        provider: 'google',
        callbackURL: `${resolve('/account')}?linked=google`,
        errorCallbackURL: resolve('/account')
      });
      if (error) linkMessage = 'We couldn’t connect Google. Please try again.';
    } catch {
      linkMessage = networkErrorMessage();
    } finally {
      linking = false;
    }
  }

  // ---- Invitations to join a business ----
  let invitationBusy = $state('');
  let invitationMessage = $state('');
  let invitationStatus = $state('');
  let declineDialog = $state<ConfirmDialog>();
  let declining = $state<(typeof data.invitations)[number] | null>(null);
  const roleWithArticle = (role: 'admin' | 'host') => (role === 'admin' ? 'an admin' : 'a host');
  const formatExpiry = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

  async function answerInvitation(invitation: (typeof data.invitations)[number], action: 'accept' | 'decline') {
    if (invitationBusy) return;
    invitationBusy = invitation.id;
    invitationMessage = '';
    invitationStatus = '';
    try {
      const response = await fetch(`/api/account/invitations/${encodeURIComponent(invitation.id)}/${action}`, { method: 'POST' });
      if (!response.ok) {
        invitationMessage = await apiErrorMessage(response, action === 'accept'
          ? 'We couldn’t accept this invitation. Please try again.'
          : 'We couldn’t decline this invitation. Please try again.');
        await invalidateAll();
        return;
      }
      if (action === 'accept') {
        await goto(resolve('/home'), { invalidateAll: true });
        return;
      }
      await invalidateAll();
      invitationStatus = `You declined the invitation from ${invitation.organizationName}.`;
    } catch {
      invitationMessage = networkErrorMessage();
    } finally {
      invitationBusy = '';
    }
  }

  function requestDecline(invitation: (typeof data.invitations)[number]) {
    declining = invitation;
    declineDialog?.open();
  }

  // ---- Leave the business ----
  let leaveDialog = $state<ConfirmDialog>();
  let leaveMessage = $state('');

  async function leaveBusiness() {
    leaveMessage = '';
    try {
      const response = await fetch('/api/organization/leave', { method: 'POST' });
      if (!response.ok) {
        leaveMessage = await apiErrorMessage(response, 'We couldn’t remove you from this business. Please try again.');
        return;
      }
      await goto(resolve('/home'), { invalidateAll: true });
    } catch {
      leaveMessage = networkErrorMessage();
    }
  }

  // ---- Log out ----
  let loggingOut = $state(false);
  let logoutMessage = $state('');

  async function logOut() {
    loggingOut = true;
    logoutMessage = '';
    try {
      const { error } = await authClient.signOut();
      if (error) {
        logoutMessage = 'Unable to log out. Please try again.';
        return;
      }
      await goto(resolve('/'), { invalidateAll: true });
    } catch {
      logoutMessage = networkErrorMessage();
    } finally {
      loggingOut = false;
    }
  }

  // ---- Delete ----
  let deleteDialog = $state<HTMLDialogElement>();
  let deletePassword = $state('');
  let deleteMessage = $state('');
  let deleting = $state(false);

  function openDelete() {
    deletePassword = '';
    deleteMessage = '';
    deleteDialog?.showModal();
  }

  async function deleteAccount(event: SubmitEvent) {
    event.preventDefault();
    deleteMessage = '';
    if (data.hasPassword && !deletePassword) {
      deleteMessage = 'Enter your password to confirm.';
      return;
    }
    deleting = true;
    try {
      const { error } = await authClient.deleteUser(data.hasPassword ? { password: deletePassword } : {});
      if (error) {
        deleteMessage = authErrorMessage(error, 'We couldn’t delete your account. Please try again.');
        return;
      }
      deleteDialog?.close();
      await goto(`${resolve('/')}?deleted=1`, { invalidateAll: true });
    } catch {
      deleteMessage = networkErrorMessage();
    } finally {
      deleting = false;
    }
  }
</script>

<svelte:head><title>Settings | LineFlow</title></svelte:head>

{#if data.business && !data.business.isOwner}
  <ConfirmDialog bind:this={leaveDialog} title={`Leave ${data.business.name}?`}
    message="You’ll lose access to its queues. An admin can add you back later."
    confirmLabel="Leave" onconfirm={leaveBusiness} />
{/if}

<ConfirmDialog bind:this={declineDialog} title={`Decline the invitation from ${declining?.organizationName ?? ''}?`}
  message="You won’t join this business. They can invite you again later."
  confirmLabel="Decline" onconfirm={() => { if (declining) answerInvitation(declining, 'decline'); declining = null; }} />

<div class="mx-auto max-w-2xl space-y-6">
  <h1 class="text-3xl font-medium tracking-tight">Settings</h1>
  <FormAlert message={oauthError} />

  {#if data.invitations.length > 0 || invitationStatus || invitationMessage}
    <section class={section} aria-labelledby="invitations-heading">
      <h2 id="invitations-heading" class="text-lg font-medium">Invitations</h2>
      <p class="mt-1 text-sm text-muted">Businesses that invited you to join their team. You’re only added if you accept.</p>
      <div class="mt-3 space-y-3">
        {#if invitationStatus}<p role="status" class="rounded-control border border-line bg-sage p-3 text-sm">{invitationStatus}</p>{/if}
        <FormAlert message={invitationMessage} />
      </div>
      {#if data.invitations.length > 0}
        <ul class="mt-2 divide-y divide-line">
          {#each data.invitations as invitation (invitation.id)}
            <li class="py-4">
              <p class="font-medium">{invitation.organizationName}</p>
              <p class="mt-1 text-sm text-muted">
                {invitation.invitedByName || 'Someone'} invited you as {roleWithArticle(invitation.role)} · expires {formatExpiry(invitation.expiresAt)}
              </p>
              {#if data.business}
                <p class="mt-2 text-sm text-muted">You’re already part of {data.business.name}. Leave it first to accept this one.</p>
              {/if}
              <div class="mt-3 flex flex-wrap gap-2">
                <Button onclick={() => answerInvitation(invitation, 'accept')} disabled={Boolean(data.business) || (invitationBusy !== '' && invitationBusy !== invitation.id)}
                  loading={invitationBusy === invitation.id} loadingLabel="Joining…">Accept<span class="sr-only"> invitation from {invitation.organizationName}</span></Button>
                <Button variant="secondary" onclick={() => requestDecline(invitation)} disabled={invitationBusy !== ''}>Decline<span class="sr-only"> invitation from {invitation.organizationName}</span></Button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  <section class={section} aria-labelledby="profile-heading">
    <h2 id="profile-heading" class="text-lg font-medium">Profile</h2>
    <div class="mt-5">
      <ImagePicker id="profile-photo" label="Photo" image={data.profile.image} fallback={initials(data.profile.name)} onchange={saveImage} />
    </div>
    <form novalidate class="mt-6 space-y-4" onsubmit={saveName}>
      <div>
        <TextField id="profile-name" label="Name" autocomplete="name" bind:value={name} error={nameError}
          oninput={() => { nameError = undefined; nameStatus = ''; }} />
      </div>
      <p class="text-sm text-muted">Email: <span class="text-ink">{data.profile.email}</span>{data.profile.emailVerified ? ' · Verified' : ''}</p>
      <div class="flex items-center gap-3">
        <Button type="submit" variant="secondary" loading={savingName} loadingLabel="Saving…" disabled={name.trim() === data.profile.name}>Save name</Button>
        {#if nameStatus}<p role="status" class="text-sm text-action">{nameStatus}</p>{/if}
      </div>
    </form>
  </section>

  {#if data.business}
    <section class={section} aria-labelledby="business-heading">
      <h2 id="business-heading" class="text-lg font-medium">Business</h2>
      {#if data.business.role === 'admin'}
        <p class="mt-1 text-sm text-muted">You’re an admin at {data.business.name}. Its name, logo and brand color are in the admin workspace.</p>
        <a href={resolve('/admin/settings')} class="mt-3 inline-flex min-h-11 items-center text-sm underline underline-offset-4">Business settings</a>
      {:else}
        <p class="mt-1 text-sm text-muted">You’re a host at {data.business.name}.</p>
      {/if}
      <div class="mt-6 border-t border-line pt-5">
        <h3 class="font-medium">Leave {data.business.name}</h3>
        {#if data.business.isOwner}
          <p class="mt-1 text-sm text-muted">You own this business. Make another admin the owner from the Team page, then you can leave.</p>
          <a href={resolve('/admin/team')} class="mt-3 inline-flex min-h-11 items-center text-sm underline underline-offset-4">Go to Team</a>
        {:else}
          <p class="mt-1 text-sm text-muted">You’ll lose access to its queues. Your account stays.</p>
          <FormAlert message={leaveMessage} />
          <div class="mt-3"><Button variant="secondary" onclick={() => leaveDialog?.open()}>Leave business</Button></div>
        {/if}
      </div>
    </section>
  {/if}

  <section class={section} aria-labelledby="password-heading">
    <h2 id="password-heading" class="text-lg font-medium">Password</h2>
    {#if data.hasPassword}
      <form novalidate class="mt-5 space-y-4" onsubmit={changePassword}>
        <div>
          <TextField id="current-password" label="Current password" type="password" autocomplete="current-password"
            bind:value={currentPassword} error={passwordErrors.current} oninput={() => { passwordErrors.current = undefined; passwordStatus = ''; }} />
        </div>
        <div>
          <TextField id="new-password" label="New password" type="password" autocomplete="new-password"
            bind:value={newPassword} error={passwordErrors.next} aria-describedby={newPassword ? 'new-password-rules' : undefined}
            oninput={() => { passwordErrors.next = undefined; passwordStatus = ''; }} />
          {#if newPassword}<PasswordRules password={newPassword} id="new-password-rules" />{/if}
        </div>
        <label class="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" bind:checked={signOutOthers} class="size-4 accent-[var(--color-action)]" />
          Log out other devices
        </label>
        <FormAlert message={passwordMessage} />
        <div class="flex items-center gap-3">
          <Button type="submit" variant="secondary" loading={savingPassword} loadingLabel="Saving…">Change password</Button>
          {#if passwordStatus}<p role="status" class="text-sm text-action">{passwordStatus}</p>{/if}
        </div>
      </form>
    {:else}
      <p class="mt-3 text-sm text-muted">You sign in with Google, so there’s no password to change.</p>
    {/if}
  </section>

  {#if data.googleAuthEnabled}
    <section class={section} aria-labelledby="google-heading">
      <h2 id="google-heading" class="text-lg font-medium">Google</h2>
      {#if data.hasGoogle || page.url.searchParams.get('linked') === 'google'}
        <p class="mt-3 text-sm text-muted">Connected. You can sign in with Google.</p>
      {:else}
        <p class="mt-3 text-sm text-muted">Use a Google account with the same email to sign in.</p>
        <div class="mt-4"><Button variant="secondary" onclick={connectGoogle} loading={linking} loadingLabel="Connecting…">Connect Google</Button></div>
        <div class="mt-3"><FormAlert message={linkMessage} /></div>
      {/if}
    </section>
  {/if}

  <section class={section} aria-labelledby="logout-heading">
    <h2 id="logout-heading" class="text-lg font-medium">Log out</h2>
    <p class="mt-2 text-sm text-muted">Signed in as {data.profile.email}.</p>
    <div class="mt-4"><Button variant="secondary" onclick={logOut} loading={loggingOut} loadingLabel="Logging out…">Log out</Button></div>
    <div class="mt-3"><FormAlert message={logoutMessage} /></div>
  </section>

  <section class="rounded-control border border-red-200 bg-white p-6" aria-labelledby="delete-heading">
    <h2 id="delete-heading" class="text-lg font-medium">Delete account</h2>
    <p class="mt-2 text-sm text-muted">This can’t be undone.</p>
    <button type="button" class="mt-4 min-h-11 rounded-control border border-red-300 px-4 font-medium text-red-800 hover:bg-red-50" onclick={openDelete}>Delete account</button>
  </section>
</div>

<dialog bind:this={deleteDialog} aria-labelledby="delete-dialog-title" class="m-auto w-[min(26rem,90vw)] rounded-control bg-white p-6 text-ink backdrop:bg-black/40">
  <form novalidate onsubmit={deleteAccount}>
    <h2 id="delete-dialog-title" class="text-xl font-semibold">Delete your account?</h2>
    <p class="mt-2 text-sm text-muted">
      Your tickets are released and you’ll be signed out.
      {#if data.business?.isOwner}Your business passes to another admin, or closes if you’re its only member.{/if}
    </p>
    {#if data.hasPassword}
      <div class="mt-4">
        <TextField id="delete-password" label="Password" type="password" autocomplete="current-password" bind:value={deletePassword}
          oninput={() => (deleteMessage = '')} />
      </div>
    {/if}
    <div class="mt-4"><FormAlert message={deleteMessage} /></div>
    <div class="mt-5 flex flex-wrap gap-2">
      <Button variant="secondary" onclick={() => deleteDialog?.close()}>Cancel</Button>
      <button type="submit" class="min-h-11 rounded-control border border-red-800 bg-red-800 px-4 font-medium text-white disabled:opacity-50" disabled={deleting}>
        {deleting ? 'Deleting…' : 'Delete account'}
      </button>
    </div>
  </form>
</dialog>
