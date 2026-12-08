import { beforeEach, describe, expect, it } from 'vitest';
import { createOrganization, findBusinessByCode, getMyOrganization, updateOrganization } from './organization-domain';
import { createQueue, getQueueDetail, joinQueue, transitionQueue, type Actor } from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

const anonymous: Actor = { id: 'anonymous', role: 'customer', verifiedEmail: false, organizationId: null, isGuest: true };
const guest = (id: string): Actor => ({ id, role: 'customer', verifiedEmail: false, organizationId: null, isGuest: true });

let world: ReturnType<typeof createMemoryDeps>;
let code: string;
let publicId: string;
let privateId: string;

beforeEach(async () => {
  world = createMemoryDeps();
  world.addUser('ana');
  await createOrganization(world.deps, await world.actorFor('ana'), { name: 'Student Services' });
  await updateOrganization(world.deps, await world.actorFor('ana'), { publicDirectory: true });
  code = (await getMyOrganization(world.deps, await world.actorFor('ana'))).organization.publicCode;
  const admin = await world.actorFor('ana');
  publicId = (await createQueue(world.deps, admin, { name: 'Advising', capacity: 5, averageServiceMinutes: 6 })).id;
  privateId = (await createQueue(world.deps, admin, { name: 'VIP', capacity: 5, visibility: 'private' })).id;
  const closedId = (await createQueue(world.deps, admin, { name: 'Old', capacity: 5 })).id;
  await transitionQueue(world.deps, admin, publicId, 'open');
  await transitionQueue(world.deps, admin, privateId, 'open');
  await transitionQueue(world.deps, admin, closedId, 'closed');
});

describe('finding a business by its code', () => {
  it('lists only public queues that are not closed', async () => {
    const result = await findBusinessByCode(world.deps, code.toLowerCase());
    expect(result.organization).toMatchObject({ name: 'Student Services', customerAccess: 'guest' });
    expect(result.queues.map((q) => q.name)).toEqual(['Advising']);
  });

  it('ignores spaces and dashes in the code', async () => {
    const spaced = `${code.slice(0, 3)} - ${code.slice(3)}`;
    expect((await findBusinessByCode(world.deps, spaced)).organization.publicCode).toBe(code);
  });

  it('says clearly when no business uses the code', async () => {
    await expect(findBusinessByCode(world.deps, 'ZZZZZZ')).rejects.toMatchObject({ status: 404, code: 'BUSINESS_NOT_FOUND' });
    await expect(findBusinessByCode(world.deps, 'ab')).rejects.toMatchObject({ status: 404 });
  });
});

describe('public queue page', () => {
  it('includes the business, the estimate and the server time', async () => {
    const detail = await getQueueDetail(world.deps, anonymous, publicId);
    expect(detail).toMatchObject({ organization: { name: 'Student Services' }, minutesPerCustomer: 6, waitingCount: 0, myEntry: null });
    expect('serverTime' in detail).toBe(true);
  });

  it('opens private queues by their link and lets guests join them', async () => {
    expect((await getQueueDetail(world.deps, anonymous, privateId)).queue).toMatchObject({ name: 'VIP', visibility: 'private' });
    const { entry } = await joinQueue(world.deps, guest('guest_1'), privateId, { name: 'Sam' });
    const detail = await getQueueDetail(world.deps, guest('guest_1'), privateId);
    expect(detail).toMatchObject({ myEntry: { id: entry.id, position: 1 } });
  });
});
