import { beforeEach, describe, expect, it } from 'vitest';
import {
  acceptInvitation, addMember, changeMemberRole, createInvitation, createOrganization, getMyOrganization,
  leaveOrganization, previewInvitation, removeMember, revokeInvitation, transferOwnership
} from './organization-domain';
import { createMemoryDeps } from './testing/memory-stores';

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

let world: ReturnType<typeof createMemoryDeps>;
const actor = (id: string) => world.actorFor(id);

beforeEach(async () => {
  world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'bo', 'zed']) world.addUser(id);
  await createOrganization(world.deps, await actor('ana'), { name: 'Student Services' });
});

describe('organizations', () => {
  it('makes the creator the owner and admin', async () => {
    const me = await actor('ana');
    expect(me).toMatchObject({ role: 'admin' });
    expect(world.users.get('ana')?.role).toBe('admin');
    const overview = await getMyOrganization(world.deps, me);
    expect(overview.organization).toMatchObject({ name: 'Student Services', ownerId: 'ana' });
    expect(overview.organization.publicCode).toMatch(/^[ACDEFGHJKLMNPQRTUVWXY34679]{6}$/);
  });

  it('allows only one organization per person', async () => {
    await expectError(createOrganization(world.deps, await actor('ana'), { name: 'Second' }), 409, 'ALREADY_IN_ORGANIZATION');
  });

  it('rejects an invalid timezone', async () => {
    await expectError(createOrganization(world.deps, await actor('zed'), { name: 'Z Org', timezone: 'Mars/Base' }), 400, 'INVALID_INPUT');
  });
});

describe('members', () => {
  it('adds an existing account as a host', async () => {
    const member = await addMember(world.deps, await actor('ana'), { email: 'HAL@example.com' });
    expect(member).toMatchObject({ userId: 'hal', role: 'host' });
    expect(await actor('hal')).toMatchObject({ role: 'host' });
    expect(world.users.get('hal')?.role).toBe('host');
  });

  it('points to invitations when the account does not exist', async () => {
    await expectError(addMember(world.deps, await actor('ana'), { email: 'new@example.com' }), 404, 'USER_NOT_FOUND');
  });

  it('refuses people who already belong to another organization', async () => {
    await createOrganization(world.deps, await actor('zed'), { name: 'Other' });
    await expectError(addMember(world.deps, await actor('ana'), { email: 'zed@example.com' }), 409, 'MEMBER_OF_OTHER_ORGANIZATION');
  });

  it('only lets admins manage members', async () => {
    await addMember(world.deps, await actor('ana'), { email: 'hal@example.com' });
    await expectError(addMember(world.deps, await actor('hal'), { email: 'bo@example.com' }), 403, 'FORBIDDEN');
    await expectError(removeMember(world.deps, await actor('hal'), 'ana'), 403, 'FORBIDDEN');
  });

  it('promotes a host to admin and protects the owner and the last admin', async () => {
    await addMember(world.deps, await actor('ana'), { email: 'hal@example.com' });
    await changeMemberRole(world.deps, await actor('ana'), 'hal', { role: 'admin' });
    expect(await actor('hal')).toMatchObject({ role: 'admin' });
    await expectError(changeMemberRole(world.deps, await actor('hal'), 'ana', { role: 'host' }), 409, 'OWNER_ROLE_LOCKED');
    await expectError(removeMember(world.deps, await actor('hal'), 'ana'), 409, 'OWNER_CANNOT_BE_REMOVED');
  });

  it('turns a removed member back into a customer', async () => {
    await addMember(world.deps, await actor('ana'), { email: 'hal@example.com' });
    await removeMember(world.deps, await actor('ana'), 'hal');
    expect(await actor('hal')).toMatchObject({ role: 'customer', organizationId: null });
    expect(world.users.get('hal')?.role).toBe('customer');
  });
});

describe('ownership', () => {
  beforeEach(async () => {
    await addMember(world.deps, await actor('ana'), { email: 'hal@example.com', role: 'admin' });
    await addMember(world.deps, await actor('ana'), { email: 'bo@example.com' });
  });

  it('lets the owner hand the organization to another admin, then leave', async () => {
    const organization = await transferOwnership(world.deps, await actor('ana'), { userId: 'hal' });
    expect(organization.ownerId).toBe('hal');
    expect(await actor('ana')).toMatchObject({ role: 'admin' });
    await leaveOrganization(world.deps, await actor('ana'));
    expect(await actor('ana')).toMatchObject({ role: 'customer', organizationId: null });
    expect(world.users.get('ana')?.role).toBe('customer');
  });

  it('only transfers from the owner to an admin', async () => {
    await expectError(transferOwnership(world.deps, await actor('hal'), { userId: 'hal' }), 403, 'OWNER_ONLY');
    await expectError(transferOwnership(world.deps, await actor('ana'), { userId: 'bo' }), 409, 'OWNER_MUST_BE_ADMIN');
    await expectError(transferOwnership(world.deps, await actor('ana'), { userId: 'ana' }), 409, 'ALREADY_OWNER');
    await expectError(transferOwnership(world.deps, await actor('ana'), { userId: 'zed' }), 404, 'MEMBER_NOT_FOUND');
  });

  it('makes the owner transfer before leaving, and lets hosts leave', async () => {
    await expectError(leaveOrganization(world.deps, await actor('ana')), 409, 'OWNER_MUST_TRANSFER');
    await leaveOrganization(world.deps, await actor('bo'));
    expect(await actor('bo')).toMatchObject({ role: 'customer', organizationId: null });
    await expectError(leaveOrganization(world.deps, await actor('zed')), 404, 'NO_ORGANIZATION');
  });
});

describe('invitations', () => {
  it('lets the invited email accept and join with the invited role', async () => {
    const { token, acceptPath, invitation } = await createInvitation(world.deps, await actor('ana'), { email: 'new@example.com', role: 'admin' });
    expect(acceptPath).toBe(`/invite/${token}`);
    expect(invitation).not.toHaveProperty('tokenHash');
    world.addUser('newbie', 'new@example.com');
    expect(await previewInvitation(world.deps, await actor('newbie'), token)).toMatchObject({
      organizationName: 'Student Services', role: 'admin', emailMatches: true
    });
    expect(await acceptInvitation(world.deps, await actor('newbie'), token)).toMatchObject({ role: 'admin' });
    expect(await actor('newbie')).toMatchObject({ role: 'admin' });
    await expectError(acceptInvitation(world.deps, await actor('newbie'), token), 409, 'INVITATION_USED');
  });

  it('rejects a different signed-in email', async () => {
    const { token } = await createInvitation(world.deps, await actor('ana'), { email: 'hal-work@example.com' });
    await expectError(acceptInvitation(world.deps, await actor('hal'), token), 403, 'INVITATION_EMAIL_MISMATCH');
  });

  it('rejects unknown, revoked and expired tokens', async () => {
    await expectError(acceptInvitation(world.deps, await actor('hal'), 'nope'), 404, 'INVITATION_NOT_FOUND');
    const revoked = await createInvitation(world.deps, await actor('ana'), { email: 'hal@example.com' });
    await revokeInvitation(world.deps, await actor('ana'), revoked.invitation.id);
    await expectError(acceptInvitation(world.deps, await actor('hal'), revoked.token), 404, 'INVITATION_NOT_FOUND');
    const expired = await createInvitation(world.deps, await actor('ana'), { email: 'hal@example.com' });
    world.invitations.get(expired.invitation.id)!.expiresAt = new Date(Date.now() - 1000).toISOString();
    await expectError(acceptInvitation(world.deps, await actor('hal'), expired.token), 410, 'INVITATION_EXPIRED');
  });

  it('replaces an earlier pending invitation for the same email', async () => {
    const first = await createInvitation(world.deps, await actor('ana'), { email: 'hal@example.com' });
    await createInvitation(world.deps, await actor('ana'), { email: 'hal@example.com' });
    const overview = await getMyOrganization(world.deps, await actor('ana'));
    expect('invitations' in overview && overview.invitations).toHaveLength(1);
    await expectError(acceptInvitation(world.deps, await actor('hal'), first.token), 404, 'INVITATION_NOT_FOUND');
  });
});
