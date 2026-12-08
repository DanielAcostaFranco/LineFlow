import { beforeEach, describe, expect, it } from 'vitest';
import { createOrganization, findBusinessByCode, getMyOrganization, updateOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import { createQueue, getQueueDetail, joinQueue, listQueues, transitionQueue, type Actor } from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

const guest = (id: string): Actor => ({ id, role: 'customer', verifiedEmail: false, organizationId: null, isGuest: true });

let world: ReturnType<typeof createMemoryDeps>;
let code: string;
let queueId: string;
const admin = () => world.actorFor('ana');

beforeEach(async () => {
  world = createMemoryDeps();
  world.addUser('ana');
  world.addUser('hal');
  await createOrganization(world.deps, await admin(), { name: 'Acme Internal' });
  code = (await getMyOrganization(world.deps, await admin())).organization.publicCode;
  queueId = (await createQueue(world.deps, await admin(), { name: 'IT help desk', capacity: 5 })).id;
  await transitionQueue(world.deps, await admin(), queueId, 'open');
});

describe('finding a business by its code (publicDirectory)', () => {
  it('is off for new organizations', async () => {
    expect((await getMyOrganization(world.deps, await admin())).organization.publicDirectory).toBe(false);
  });

  it('treats organizations created before the setting as off', async () => {
    const stored = (await world.deps.organizations.findOrganizationByCode(code))!;
    const { publicDirectory: _omit, ...legacy } = stored;
    await world.deps.organizations.updateOrganization(legacy);
    expect((await getMyOrganization(world.deps, await admin())).organization.publicDirectory).toBe(false);
    await expect(findBusinessByCode(world.deps, code)).rejects.toMatchObject({ status: 404, code: 'BUSINESS_NOT_FOUND' });
  });

  it('answers like an unknown code while off', async () => {
    const unknown = await findBusinessByCode(world.deps, 'ZZZZZZ').catch((error) => error);
    const hidden = await findBusinessByCode(world.deps, code).catch((error) => error);
    expect(hidden).toMatchObject({ status: 404, code: 'BUSINESS_NOT_FOUND' });
    expect({ status: hidden.status, code: hidden.code, message: hidden.message })
      .toEqual({ status: unknown.status, code: unknown.code, message: unknown.message });
  });

  it('keeps its queues out of the public queue list while off', async () => {
    expect(await listQueues(world.deps, guest('anonymous'))).toEqual([]);
  });

  it('still lets people join a queue through its direct link while off', async () => {
    const detail = await getQueueDetail(world.deps, guest('guest_1'), queueId);
    expect(detail.queue).toMatchObject({ name: 'IT help desk' });
    const { position } = await joinQueue(world.deps, guest('guest_1'), queueId, { name: 'Sam' });
    expect(position).toBe(1);
  });

  it('shows the business and its public queues once turned on, and hides them again when off', async () => {
    await updateOrganization(world.deps, await admin(), { publicDirectory: true });
    const found = await findBusinessByCode(world.deps, code);
    expect(found.organization.name).toBe('Acme Internal');
    expect(found.queues.map((queue) => queue.name)).toEqual(['IT help desk']);
    expect((await listQueues(world.deps, guest('anonymous'))).map((queue) => queue.name)).toEqual(['IT help desk']);

    await updateOrganization(world.deps, await admin(), { publicDirectory: false });
    await expect(findBusinessByCode(world.deps, code)).rejects.toMatchObject({ status: 404 });
    expect(await listQueues(world.deps, guest('anonymous'))).toEqual([]);
  });

  it('only lists queues of organizations that opted in', async () => {
    world.addUser('bo');
    await createOrganization(world.deps, await world.actorFor('bo'), { name: 'Barber Bo' });
    await updateOrganization(world.deps, await world.actorFor('bo'), { publicDirectory: true });
    const cut = (await createQueue(world.deps, await world.actorFor('bo'), { name: 'Haircuts', capacity: 5 })).id;
    await transitionQueue(world.deps, await world.actorFor('bo'), cut, 'open');
    expect((await listQueues(world.deps, guest('anonymous'))).map((queue) => queue.name)).toEqual(['Haircuts']);
  });

  it('can only be changed by an admin', async () => {
    await inviteAndAccept(world.deps, await admin(), { email: 'hal@example.com', role: 'host' });
    await expect(updateOrganization(world.deps, await world.actorFor('hal'), { publicDirectory: true }))
      .rejects.toMatchObject({ status: 403 });
    await expect(updateOrganization(world.deps, guest('anonymous'), { publicDirectory: true }))
      .rejects.toMatchObject({ status: 403 });
    await expect(findBusinessByCode(world.deps, code)).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a non-boolean value', async () => {
    await expect(updateOrganization(world.deps, await admin(), { publicDirectory: 'yes' }))
      .rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
  });
});
