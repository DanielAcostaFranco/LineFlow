import { beforeEach, describe, expect, it } from 'vitest';
import { createInvitation, createOrganization, getMyOrganization, listMembers, updateOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import { advanceNext, createQueue, getQueueDetail, joinQueue, leaveQueue, listQueues, transitionQueue, type Actor } from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

const guest = (id = 'guest_abc'): Actor => ({ id, role: 'customer', verifiedEmail: false, organizationId: null, isGuest: true });

let world: ReturnType<typeof createMemoryDeps>;
let queueId: string;

beforeEach(async () => {
  world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'cam']) world.addUser(id);
  await createOrganization(world.deps, await world.actorFor('ana'), { name: 'Student Services' });
  await updateOrganization(world.deps, await world.actorFor('ana'), { publicDirectory: true });
  await inviteAndAccept(world.deps, await world.actorFor('ana'), { email: 'hal@example.com' });
  queueId = (await createQueue(world.deps, await world.actorFor('ana'), { name: 'Advising', capacity: 5, hostIds: ['hal'] })).id;
  await transitionQueue(world.deps, await world.actorFor('hal'), queueId, 'open');
});

const setAccess = async (customerAccess: string) =>
  updateOrganization(world.deps, await world.actorFor('ana'), { customerAccess });

describe('customer access: guest (default)', () => {
  it('defaults new organizations to guest access and exposes it on the queue', async () => {
    const overview = await getMyOrganization(world.deps, await world.actorFor('ana'));
    expect(overview.organization.customerAccess).toBe('guest');
    const detail = await getQueueDetail(world.deps, guest('anonymous'), queueId);
    expect(detail.queue).toMatchObject({ customerAccess: 'guest' });
  });

  it('lets a guest join with a name, see their place and leave', async () => {
    const { entry, position } = await joinQueue(world.deps, guest(), queueId, { name: '  Sam  ' });
    expect(entry).toMatchObject({ customerId: 'guest_abc', customerName: 'Sam' });
    expect(position).toBe(1);
    const detail = await getQueueDetail(world.deps, guest(), queueId);
    expect(detail).toMatchObject({ myEntry: { id: entry.id, position: 1 } });
    expect((await leaveQueue(world.deps, guest(), entry.id)).status).toBe('left');
  });

  it('requires a guest name and one ticket per guest', async () => {
    await expectError(joinQueue(world.deps, guest(), queueId, {}), 400, 'INVALID_INPUT');
    await joinQueue(world.deps, guest(), queueId, { name: 'Sam' });
    await expectError(joinQueue(world.deps, guest(), queueId, { name: 'Sam' }), 409, 'ALREADY_JOINED');
  });

  it('still lets signed-in customers join, verified or not', async () => {
    await joinQueue(world.deps, await world.actorFor('cam', false), queueId);
  });

  it('shows public queues to anonymous visitors', async () => {
    expect((await listQueues(world.deps, guest('anonymous'))).map((q) => q.name)).toEqual(['Advising']);
  });
});

describe('customer access: account', () => {
  beforeEach(() => setAccess('account'));

  it('turns guests away and asks them to log in', async () => {
    await expectError(joinQueue(world.deps, guest(), queueId, { name: 'Sam' }), 401, 'ACCOUNT_REQUIRED');
  });

  it('accepts signed-in customers without a verified email', async () => {
    const { entry } = await joinQueue(world.deps, await world.actorFor('cam', false), queueId);
    expect(entry.customerName).toBe('cam');
  });
});

describe('customer access: verified_account', () => {
  beforeEach(() => setAccess('verified_account'));

  it('requires a verified email', async () => {
    await expectError(joinQueue(world.deps, guest(), queueId, { name: 'Sam' }), 401, 'ACCOUNT_REQUIRED');
    await expectError(joinQueue(world.deps, await world.actorFor('cam', false), queueId), 403, 'EMAIL_NOT_VERIFIED');
    await joinQueue(world.deps, await world.actorFor('cam', true), queueId);
  });

  it('rejects unknown access modes', async () => {
    await expectError(setAccess('everyone'), 400, 'INVALID_INPUT');
  });
});

describe('staff must verify their email before changing anything', () => {
  it('blocks unverified admins from creating queues, inviting or changing settings', async () => {
    const admin = await world.actorFor('ana', false);
    await expectError(createQueue(world.deps, admin, { name: 'X', capacity: 5 }), 403, 'EMAIL_NOT_VERIFIED');
    await expectError(createInvitation(world.deps, admin, { email: 'new@example.com' }), 403, 'EMAIL_NOT_VERIFIED');
    await expectError(updateOrganization(world.deps, admin, { name: 'Renamed' }), 403, 'EMAIL_NOT_VERIFIED');
  });

  it('blocks unverified hosts from running their queue', async () => {
    const host = await world.actorFor('hal', false);
    await expectError(transitionQueue(world.deps, host, queueId, 'paused'), 403, 'EMAIL_NOT_VERIFIED');
    await expectError(advanceNext(world.deps, host, queueId), 403, 'EMAIL_NOT_VERIFIED');
  });

  it('still lets unverified staff read their organization and queues', async () => {
    const admin = await world.actorFor('ana', false);
    expect(await getMyOrganization(world.deps, admin)).toMatchObject({ emailVerified: false });
    expect(await listMembers(world.deps, admin)).toHaveLength(2);
    expect(await listQueues(world.deps, admin)).toHaveLength(1);
  });

  it('lets an unverified user register a business (they verify afterwards)', async () => {
    world.addUser('new');
    await createOrganization(world.deps, await world.actorFor('new', false), { name: 'New Biz', customerAccess: 'account' });
    expect((await getMyOrganization(world.deps, await world.actorFor('new', false))).organization.customerAccess).toBe('account');
  });
});
