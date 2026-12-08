<script lang="ts">
  import { tick } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import StatusBadge from '#lib/components/StatusBadge.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import {
    AdminApiError, adminRequest, formatDate, roleLabel,
    type AdminInvitation, type AdminMember, type MemberRole
  } from '#lib/client/admin-api.ts';

  let { members, invitations, organizationName, myId, canWrite }: {
    members: AdminMember[]; invitations: AdminInvitation[]; organizationName: string; myId: string; canWrite: boolean;
  } = $props();

  let busy = $state(false);
  let status = $state('');
  let error = $state('');

  async function run(action: () => Promise<unknown>, success: string) {
    if (busy) return false;
    busy = true; status = ''; error = '';
    try {
      await action();
      await invalidateAll();
      status = success;
      return true;
    } catch (e) {
      error = e instanceof AdminApiError ? e.message : 'Something went wrong. Try again.';
      return false;
    } finally { busy = false; }
  }

  // ---- Role changes and removal (both confirmed first) ----
  let confirmDialog = $state<ConfirmDialog>();
  let pending = $state<{ title: string; message: string; label: string; act: () => void } | null>(null);
  function ask(next: NonNullable<typeof pending>) { pending = next; confirmDialog?.open(); }

  function requestRole(member: AdminMember, role: MemberRole, select: HTMLSelectElement) {
    select.value = member.role; // keep the saved role showing until the change succeeds
    if (role === member.role) return;
    ask({
      title: role === 'admin' ? `Make ${member.name} an admin?` : `Make ${member.name} a host?`,
      message: role === 'admin'
        ? 'Admins can manage the team, change roles and create or close any queue.'
        : 'They’ll lose admin access but can still run the queues they’re assigned to.',
      label: role === 'admin' ? 'Make admin' : 'Make host',
      act: () => run(() => adminRequest('PATCH', `/api/organization/members/${member.userId}`, { role }),
        `${member.name} is now ${role === 'admin' ? 'an admin' : 'a host'}.`)
    });
  }

  function requestRemove(member: AdminMember) {
    ask({
      title: `Remove ${member.name}?`,
      message: `They’ll lose access to ${organizationName} and be unassigned from every queue.`,
      label: 'Remove',
      act: () => run(() => adminRequest('DELETE', `/api/organization/members/${member.userId}`), `${member.name} was removed from the team.`)
    });
  }

  const iAmOwner = $derived(members.some((m) => m.userId === myId && m.isOwner));

  function requestTransfer(member: AdminMember) {
    ask({
      title: `Make ${member.name || member.email} the owner?`,
      message: `They’ll own ${organizationName}. You’ll stay an admin, and after this you can change your own role or leave.`,
      label: 'Transfer ownership',
      act: () => run(() => adminRequest('POST', '/api/organization/transfer-ownership', { userId: member.userId }),
        `${member.name || member.email} is now the owner.`)
    });
  }

  function lockReason(member: AdminMember) {
    if (member.userId === myId) return 'You can’t change your own role.';
    if (member.isOwner) return 'The owner always stays an admin. They can transfer ownership to another admin.';
    return '';
  }

  // ---- Add someone (existing account) or invite them ----
  let email = $state('');
  let role = $state<MemberRole>('host');
  let emailError = $state('');
  let offerInvite = $state(false);
  let inviteLink = $state('');
  let invitedEmail = $state('');
  let inviteEmailSent = $state(false);
  let copied = $state(false);
  let showAdd = $state(false);

  async function openAdd() {
    showAdd = true; emailError = ''; offerInvite = false; inviteLink = '';
    await tick();
    document.getElementById('team-email')?.focus();
  }

  function validEmail() {
    emailError = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? '' : 'Enter an email address like name@example.com.';
    if (emailError) document.getElementById('team-email')?.focus();
    return !emailError;
  }

  async function add(event: SubmitEvent) {
    event.preventDefault();
    offerInvite = false; inviteLink = '';
    if (!validEmail() || busy) return;
    busy = true; status = ''; error = '';
    try {
      const { member } = await adminRequest<{ member: AdminMember }>('POST', '/api/organization/members', { email: email.trim(), role });
      await invalidateAll();
      status = `${member.name || member.email} joined as ${role === 'admin' ? 'an admin' : 'a host'}.`;
      email = '';
      showAdd = false;
    } catch (e) {
      if (e instanceof AdminApiError && e.code === 'USER_NOT_FOUND') offerInvite = true;
      else error = e instanceof AdminApiError ? e.message : 'Something went wrong. Try again.';
    } finally { busy = false; }
  }

  /** Emails the invitation; the link is also shown so it can be shared another way. */
  async function invite(to = email.trim(), inviteRole = role) {
    if (to === email.trim() && !validEmail()) return;
    let link = '';
    let sent = false;
    const ok = await run(async () => {
      const result = await adminRequest<{ acceptPath: string; emailSent: boolean }>('POST', '/api/organization/invitations', { email: to, role: inviteRole });
      link = new URL(result.acceptPath, location.origin).href;
      sent = result.emailSent;
    }, '');
    if (!ok) return;
    status = sent
      ? `Invitation sent to ${to}. Ask them to check their spam folder if they don't see it.`
      : `Invitation created for ${to}, but we couldn't email it. Copy the link below and send it to them.`;
    showAdd = true; inviteLink = link; invitedEmail = to; inviteEmailSent = sent; offerInvite = false; email = ''; copied = false;
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(inviteLink); copied = true; }
    catch { (document.getElementById('invite-link') as HTMLInputElement | null)?.select(); }
  }

  function requestRevoke(invitation: AdminInvitation) {
    ask({
      title: `Cancel the invitation for ${invitation.email}?`,
      message: 'Their invite link will stop working. You can invite them again later.',
      label: 'Cancel invitation',
      act: () => run(() => adminRequest('DELETE', `/api/organization/invitations/${invitation.id}`), `Invitation for ${invitation.email} cancelled.`)
    });
  }
</script>

<section id="team" aria-labelledby="team-heading" class="scroll-mt-4">
  <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">People</p>
  <h2 id="team-heading" class="mt-1 text-2xl font-medium tracking-tight">Team and roles</h2>
  <p class="mt-1 text-sm text-muted">Admins manage the team and every queue. Hosts run the queues they’re assigned to.</p>

  <div class="mt-4 space-y-3">
    {#if status}<p role="status" class="rounded-control border border-line bg-sage p-3 text-sm">{status}</p>{/if}
    <FormAlert message={error} />
  </div>

  <div class="mt-4 rounded-control border border-line bg-white">
    <div class="hidden grid-cols-[1fr_7rem_9rem_6rem] gap-4 border-b border-line px-5 py-2 text-xs text-muted sm:grid">
      <span>Member</span><span>Joined</span><span>Role</span><span class="sr-only">Actions</span>
    </div>
    <ul class="divide-y divide-line">
      {#each members as member (member.userId)}
        {@const locked = lockReason(member)}
        <li class="grid gap-2 px-5 py-4 sm:grid-cols-[1fr_7rem_9rem_6rem] sm:items-center sm:gap-4">
          <div class="min-w-0">
            <p class="font-medium">
              {member.name || member.email}
              {#if member.userId === myId}<span class="text-sm font-normal text-muted">(you)</span>{/if}
              {#if member.isOwner}<span class="ml-1 rounded-full bg-sage px-2 py-0.5 text-xs font-normal">Owner</span>{/if}
            </p>
            <p class="truncate text-sm text-muted">{member.email}</p>
          </div>
          <p class="text-sm text-muted"><span class="sm:hidden">Joined&nbsp;</span>{formatDate(member.joinedAt)}</p>
          <div>
            {#if locked}
              <StatusBadge label={roleLabel(member.role)} />
              <p class="mt-1 text-xs text-muted">{locked}</p>
            {:else}
              <label class="sr-only" for={'role-' + member.userId}>Role for {member.name || member.email}</label>
              <select id={'role-' + member.userId} value={member.role} disabled={!canWrite || busy}
                onchange={(e) => requestRole(member, e.currentTarget.value as MemberRole, e.currentTarget)}
                class="block min-h-11 w-full rounded-control border border-muted bg-white px-3 disabled:opacity-50">
                <option value="host">Host</option><option value="admin">Admin</option>
              </select>
            {/if}
          </div>
          <div class="flex flex-wrap gap-x-4 sm:flex-col sm:items-start">
            {#if iAmOwner && !locked && member.role === 'admin'}
              <button type="button" disabled={!canWrite || busy} onclick={() => requestTransfer(member)}
                class="min-h-11 text-left text-sm underline underline-offset-4 disabled:opacity-50">Make owner<span class="sr-only"> {member.name || member.email}</span></button>
            {/if}
            {#if !locked}
              <button type="button" disabled={!canWrite || busy} onclick={() => requestRemove(member)}
                class="min-h-11 text-sm underline underline-offset-4 disabled:opacity-50">Remove<span class="sr-only"> {member.name || member.email}</span></button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  </div>

  <div class="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start">
    {#if !showAdd}
      <button type="button" onclick={openAdd} disabled={!canWrite}
        class="flex min-h-14 w-full items-center justify-center gap-2 rounded-control border border-dashed border-muted bg-white px-4 font-medium transition-colors hover:bg-sage disabled:opacity-50">
        <span aria-hidden="true" class="text-xl leading-none">+</span> Add someone
      </button>
    {:else}
    <form novalidate onsubmit={add} class="rounded-control border border-line bg-white p-5" aria-labelledby="add-heading">
      <h3 id="add-heading" class="font-medium">Add someone</h3>
      <p class="mt-1 text-sm text-muted">Add a person who already has a LineFlow account. If they don’t have one yet, we’ll email them an invitation.</p>
      <div class="mt-4 grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div><TextField id="team-email" label="Email address" type="email" autocomplete="off" bind:value={email} error={emailError} /></div>
        <label class="text-sm font-medium">Role
          <select bind:value={role} class="mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3">
            <option value="host">Host</option><option value="admin">Admin</option>
          </select>
        </label>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <Button type="submit" loading={busy && !offerInvite} loadingLabel="Adding…" disabled={!canWrite}>Add to team</Button>
        <Button variant="secondary" onclick={() => { showAdd = false; offerInvite = false; inviteLink = ''; email = ''; emailError = ''; }}>{inviteLink ? 'Done' : 'Cancel'}</Button>
      </div>
      {#if offerInvite}
        <div role="alert" class="mt-4 rounded-control border border-line bg-sage p-3 text-sm">
          No LineFlow account uses {email.trim()} yet. Send them an invitation by email: they’ll get a link to create their account and join your team.
          <div class="mt-2"><Button onclick={() => invite()} loading={busy} loadingLabel="Sending…">Send invitation</Button></div>
        </div>
      {/if}
      {#if inviteLink}
        <div class="mt-4 rounded-control border border-line bg-canvas p-3 text-sm">
          <p class="font-medium">{inviteEmailSent ? `Invitation emailed to ${invitedEmail}.` : `We couldn’t email ${invitedEmail}.`}</p>
          <label for="invite-link" class="mt-2 block">{inviteEmailSent ? 'You can also share this link with them another way (text, chat…):' : 'Send them this link yourself:'}
            <span class="text-muted">only {invitedEmail} can use it, shown once, expires in 7 days.</span></label>
          <div class="mt-2 flex flex-wrap gap-2">
            <input id="invite-link" readonly value={inviteLink} class="min-h-11 min-w-0 flex-1 rounded-control border border-muted bg-white px-3" />
            <Button variant="secondary" onclick={copyLink}>{copied ? 'Copied' : 'Copy link'}</Button>
          </div>
        </div>
      {/if}
    </form>
    {/if}

    <section aria-labelledby="invites-heading" class="rounded-control border border-line bg-white p-5">
      <h3 id="invites-heading" class="font-medium">Pending invitations</h3>
      {#if invitations.length === 0}
        <p class="mt-2 text-sm text-muted">No pending invitations.</p>
      {:else}
        <ul class="mt-3 divide-y divide-line">
          {#each invitations as invitation (invitation.id)}
            <li class="flex flex-wrap items-center justify-between gap-2 py-3">
              <div class="min-w-0">
                <p class="truncate text-sm font-medium">{invitation.email}</p>
                <p class="text-xs text-muted">{roleLabel(invitation.role)} · expires {formatDate(invitation.expiresAt)}</p>
              </div>
              <div class="flex gap-4">
                <button type="button" disabled={!canWrite || busy} onclick={() => invite(invitation.email, invitation.role)}
                  class="min-h-11 text-sm underline underline-offset-4 disabled:opacity-50">Resend<span class="sr-only"> invitation to {invitation.email}</span></button>
                <button type="button" disabled={!canWrite || busy} onclick={() => requestRevoke(invitation)}
                  class="min-h-11 text-sm underline underline-offset-4 disabled:opacity-50">Cancel<span class="sr-only"> invitation for {invitation.email}</span></button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
</section>

<ConfirmDialog bind:this={confirmDialog} title={pending?.title ?? ''} message={pending?.message ?? ''}
  confirmLabel={pending?.label ?? 'Confirm'} onconfirm={() => { pending?.act(); pending = null; }} />
