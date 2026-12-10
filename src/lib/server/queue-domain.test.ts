import { beforeEach, describe, expect, it } from 'vitest';
import { createOrganization, removeMember, updateOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import {
  advanceNext, assignHosts, completeEntry, createQueue, deleteQueue, getQueueDetail, joinQueue, leaveQueue,
  listQueues, removeEntry, transitionQueue, updateQueue, startService, getDailySummaries, reopenQueue
} from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';
import { businessDate } from '../service-timing';

/** A queue paused with today's admission closed, as the removed "Close admission" left it. */
async function closeForToday(queueId: string) {
  const queue = (await world.deps.queues.getQueue(queueId))!;
  await world.deps.queues.updateQueue({ ...queue, status: 'paused', admissionClosedOn: businessDate(Date.now(), queue.timezone) });
}

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

let world: ReturnType<typeof createMemoryDeps>;
const actor = (id: string) => world.actorFor(id);

/** Org with admin "ana", hosts "hal" (assigned) and "hil" (not assigned), customers "cam" and "cy". */
async function setup() {
  world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'hil', 'cam', 'cy', 'zed']) world.addUser(id);
  await createOrganization(world.deps, await actor('ana'), { name: 'Student Services' });
  await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com', role: 'host' });
  await inviteAndAccept(world.deps, await actor('ana'), { email: 'hil@example.com', role: 'host' });
  const queue = await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 3, hostIds: ['hal'] });
  return queue;
}

describe('queue management permissions', () => {
  let queueId: string;
  beforeEach(async () => { queueId = (await setup()).id; });

  it('creates new queues stopped, scoped to the admin organization', async () => {
    const queue = await world.deps.queues.getQueue(queueId);
    expect(queue).toMatchObject({ status: 'paused', hostIds: ['hal'], timezone: 'America/Denver' });
    expect(queue?.organizationId).toBe((await actor('ana')).organizationId);
  });

  it('only lets admins create queues', async () => {
    await expectError(createQueue(world.deps, await actor('hal'), { name: 'X', capacity: 5 }), 403, 'FORBIDDEN');
    await expectError(createQueue(world.deps, await actor('cam'), { name: 'X', capacity: 5 }), 403, 'FORBIDDEN');
  });

  it('validates queue input', async () => {
    await expectError(createQueue(world.deps, await actor('ana'), { name: '', capacity: 5 }), 400, 'INVALID_INPUT');
    await expectError(createQueue(world.deps, await actor('ana'), { name: 'X', capacity: 0 }), 400, 'INVALID_INPUT');
  });

  it('rejects assigning people outside the organization as hosts', async () => {
    await expectError(assignHosts(world.deps, await actor('ana'), queueId, { hostIds: ['cam'] }), 400, 'INVALID_HOST');
    const queue = await assignHosts(world.deps, await actor('ana'), queueId, { hostIds: ['hal', 'hil', 'hal'] });
    expect(queue.hostIds).toEqual(['hal', 'hil']);
  });

  it('only lets admins assign hosts', async () => {
    await expectError(assignHosts(world.deps, await actor('hal'), queueId, { hostIds: ['hal', 'hil'] }), 403, 'FORBIDDEN');
  });

  it('lets assigned hosts and admins start and stop a queue', async () => {
    expect((await transitionQueue(world.deps, await actor('hal'), queueId, 'open')).status).toBe('open');
    expect((await transitionQueue(world.deps, await actor('hal'), queueId, 'paused')).status).toBe('paused');
    expect((await transitionQueue(world.deps, await actor('ana'), queueId, 'open')).status).toBe('open');
  });

  it('blocks unassigned hosts and customers from starting a queue', async () => {
    await expectError(transitionQueue(world.deps, await actor('hil'), queueId, 'open'), 403, 'FORBIDDEN');
    await expectError(transitionQueue(world.deps, await actor('cam'), queueId, 'open'), 403, 'FORBIDDEN');
  });

  it('blocks admins of another organization', async () => {
    await createOrganization(world.deps, await actor('zed'), { name: 'Other Org' });
    await expectError(transitionQueue(world.deps, await actor('zed'), queueId, 'open'), 403, 'FORBIDDEN');
  });

  it('only lets admins close a queue permanently', async () => {
    await expectError(transitionQueue(world.deps, await actor('hal'), queueId, 'closed'), 403, 'FORBIDDEN');
    await transitionQueue(world.deps, await actor('ana'), queueId, 'closed');
    await expectError(transitionQueue(world.deps, await actor('hal'), queueId, 'paused'), 409, 'QUEUE_CLOSED');
    await expectError(transitionQueue(world.deps, await actor('hal'), queueId, 'open'), 403, 'REOPEN_ADMIN_ONLY');
  });

  it('lets hosts edit capacity, slots and service time but not name or visibility', async () => {
    const queue = await updateQueue(world.deps, await actor('hal'), queueId, { capacity: 10, serviceSlots: 2, averageServiceMinutes: 7 });
    expect(queue).toMatchObject({ capacity: 10, serviceSlots: 2, averageServiceMinutes: 7 });
    await expectError(updateQueue(world.deps, await actor('hal'), queueId, { name: 'Renamed' }), 400, 'INVALID_INPUT');
    expect((await updateQueue(world.deps, await actor('ana'), queueId, { name: 'Renamed' })).name).toBe('Renamed');
  });

  it('lists queues by role', async () => {
    await updateOrganization(world.deps, await actor('ana'), { publicDirectory: true });
    await createQueue(world.deps, await actor('ana'), { name: 'Tutoring', capacity: 5 });
    expect((await listQueues(world.deps, await actor('ana'))).map((q) => q.name)).toEqual(['Advising', 'Tutoring']);
    expect((await listQueues(world.deps, await actor('hal'))).map((q) => q.name)).toEqual(['Advising']);
    expect(await listQueues(world.deps, await actor('hil'))).toEqual([]);
    const customerView = await listQueues(world.deps, await actor('cam'));
    expect(customerView.map((q) => q.name)).toEqual(['Advising', 'Tutoring']);
    expect(customerView[0]).not.toHaveProperty('hostIds');
  });

  it('unassigns a removed member from every queue', async () => {
    await removeMember(world.deps, await actor('ana'), 'hal');
    expect((await world.deps.queues.getQueue(queueId))?.hostIds).toEqual([]);
    await expectError(transitionQueue(world.deps, await actor('hal'), queueId, 'open'), 403, 'FORBIDDEN');
  });
});

describe('turns', () => {
  let queueId: string;
  beforeEach(async () => {
    queueId = (await setup()).id;
  });

  it('rejects joins while the queue is stopped', async () => {
    await expectError(joinQueue(world.deps, await actor('cam'), queueId), 409, 'QUEUE_NOT_OPEN');
  });

  it('keeps people in line when stopped and lets the host keep calling them', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    const { entry, position } = await joinQueue(world.deps, await actor('cam'), queueId);
    expect(position).toBe(1);
    expect(entry.ticketCode).toMatch(/^[A-Z][a-z]-00001$/);
    await transitionQueue(world.deps, await actor('hal'), queueId, 'paused');
    await expectError(joinQueue(world.deps, await actor('cy'), queueId), 409, 'QUEUE_NOT_OPEN');
    const called = await advanceNext(world.deps, await actor('hal'), queueId);
    expect(called).toMatchObject({ id: entry.id, status: 'called', handledBy: 'hal' });
    expect((await completeEntry(world.deps, await actor('hal'), entry.id)).status).toBe('completed');
  });

  it('prevents duplicate active tickets and enforces capacity', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    await joinQueue(world.deps, await actor('cam'), queueId);
    await expectError(joinQueue(world.deps, await actor('cam'), queueId), 409, 'ALREADY_JOINED');
    await joinQueue(world.deps, await actor('cy'), queueId);
    await joinQueue(world.deps, await actor('zed'), queueId);
    await expectError(joinQueue(world.deps, await actor('hil'), queueId), 409, 'QUEUE_FULL');
  });

  it('respects service slots when calling next', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    await joinQueue(world.deps, await actor('cam'), queueId);
    await joinQueue(world.deps, await actor('cy'), queueId);
    await advanceNext(world.deps, await actor('hal'), queueId);
    await expectError(advanceNext(world.deps, await actor('hal'), queueId), 409, 'SERVICE_SLOTS_FULL');
  });

  it('lets hosts remove waiting or called customers as no-show or skipped', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    const a = (await joinQueue(world.deps, await actor('cam'), queueId)).entry;
    const b = (await joinQueue(world.deps, await actor('cy'), queueId)).entry;
    await advanceNext(world.deps, await actor('hal'), queueId);
    const noShow = await removeEntry(world.deps, await actor('hal'), a.id, 'no_show');
    expect(noShow).toMatchObject({ status: 'no_show', handledBy: 'hal' });
    expect(noShow.noShowAt).toBeDefined();
    const skipped = await removeEntry(world.deps, await actor('ana'), b.id, 'skipped');
    expect(skipped).toMatchObject({ status: 'skipped' });
    await expectError(removeEntry(world.deps, await actor('hal'), b.id, 'no_show'), 409, 'INVALID_ENTRY_TRANSITION');
  });

  it('requires a valid removal reason and an assigned host', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    const { entry } = await joinQueue(world.deps, await actor('cam'), queueId);
    await expectError(removeEntry(world.deps, await actor('hal'), entry.id, 'gone'), 400, 'INVALID_INPUT');
    await expectError(removeEntry(world.deps, await actor('hil'), entry.id, 'no_show'), 403, 'FORBIDDEN');
    await expectError(removeEntry(world.deps, await actor('cy'), entry.id, 'no_show'), 403, 'FORBIDDEN');
  });

  it('shows staff the full line and customers only their own ticket', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    await joinQueue(world.deps, await actor('cam'), queueId);
    await joinQueue(world.deps, await actor('cy'), queueId);
    const staff = await getQueueDetail(world.deps, await actor('hal'), queueId);
    expect('waiting' in staff ? staff.waiting?.map((e) => [e.customerId, e.position]) : null).toEqual([['cam', 1], ['cy', 2]]);
    const customer = await getQueueDetail(world.deps, await actor('cy'), queueId);
    expect(customer).toMatchObject({ waitingCount: 2, myEntry: { customerId: 'cy', position: 2 } });
    expect(customer).not.toHaveProperty('waiting');
  });

  it('lets a customer leave and rejoin', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    const { entry } = await joinQueue(world.deps, await actor('cam'), queueId);
    await expectError(leaveQueue(world.deps, await actor('cy'), entry.id), 403, 'FORBIDDEN');
    expect((await leaveQueue(world.deps, await actor('cam'), entry.id)).status).toBe('left');
    expect((await joinQueue(world.deps, await actor('cam'), queueId)).entry.ticketCode).toMatch(/-00002$/);
  });

  it('closes active tickets when an admin closes the queue', async () => {
    await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
    const { entry } = await joinQueue(world.deps, await actor('cam'), queueId);
    await transitionQueue(world.deps, await actor('ana'), queueId, 'closed');
    expect(world.entries.get(entry.id)).toMatchObject({ status: 'closed', closedReason: 'queue_closed' });
  });
});

describe('admin reopen on the same day', () => {
  it('lets an admin reopen a permanently closed queue, then pause and start it like any open queue', async () => {
    const q = await setup();
    await transitionQueue(world.deps, await actor('ana'), q.id, 'closed');
    const reopened = await reopenQueue(world.deps, await actor('ana'), q.id);
    expect(reopened.status).toBe('open');
    expect((await world.deps.queues.getQueue(q.id))?.status).toBe('open');
    expect((await transitionQueue(world.deps, await actor('hal'), q.id, 'paused')).status).toBe('paused');
    expect((await transitionQueue(world.deps, await actor('hal'), q.id, 'open')).status).toBe('open');
  });

  it('lets an admin reopen a queue whose admission was closed for today', async () => {
    const q = await setup();
    await transitionQueue(world.deps, await actor('hal'), q.id, 'open');
    await closeForToday(q.id);
    const reopened = await reopenQueue(world.deps, await actor('ana'), q.id);
    expect(reopened).toMatchObject({ status: 'open' });
    expect(reopened.admissionClosedOn).toBeUndefined();
    expect((await world.deps.queues.getQueue(q.id))?.admissionClosedOn).toBeUndefined();
    // Start (/open) by an admin on a closed-for-today queue is the same reopen.
    await closeForToday(q.id);
    expect((await transitionQueue(world.deps, await actor('ana'), q.id, 'open')).status).toBe('open');
  });

  it('gives hosts a clear 403 when they try to reopen', async () => {
    const q = await setup();
    await transitionQueue(world.deps, await actor('ana'), q.id, 'closed');
    await expectError(reopenQueue(world.deps, await actor('hal'), q.id), 403, 'REOPEN_ADMIN_ONLY');
    await expectError(transitionQueue(world.deps, await actor('hal'), q.id, 'open'), 403, 'REOPEN_ADMIN_ONLY');
    await expectError(reopenQueue(world.deps, await actor('hil'), q.id), 403, 'FORBIDDEN');
    await expectError(reopenQueue(world.deps, await actor('cam'), q.id), 403, 'FORBIDDEN');
    expect((await world.deps.queues.getQueue(q.id))?.status).toBe('closed');
  });

  it('refuses to reopen a queue that is not closed', async () => {
    const q = await setup();
    await expectError(reopenQueue(world.deps, await actor('ana'), q.id), 409, 'QUEUE_NOT_CLOSED');
  });

  it('keeps tickets ended by the close closed and lets new customers join after reopening', async () => {
    const q = await setup();
    await transitionQueue(world.deps, await actor('hal'), q.id, 'open');
    const { entry: first } = await joinQueue(world.deps, await actor('cam'), q.id);
    await transitionQueue(world.deps, await actor('ana'), q.id, 'closed');
    await reopenQueue(world.deps, await actor('ana'), q.id);
    expect(world.entries.get(first.id)).toMatchObject({ status: 'closed', closedReason: 'queue_closed' });

    const { entry: second, position } = await joinQueue(world.deps, await actor('cy'), q.id);
    expect(position).toBe(1);
    // Ticket numbers continue today's sequence instead of restarting.
    expect(Number(second.ticketCode.split('-')[1])).toBe(Number(first.ticketCode.split('-')[1]) + 1);
    // The customer whose ticket was closed can join again with a new ticket.
    const { entry: again } = await joinQueue(world.deps, await actor('cam'), q.id);
    expect(again.id).not.toBe(first.id);
    const detail = await getQueueDetail(world.deps, await actor('hal'), q.id);
    expect(detail.waiting?.map((e) => e.id)).toEqual([second.id, again.id]);
  });
});

describe('per-queue access and deletion', () => {
  let queueId: string;
  beforeEach(async () => {
    queueId = (await setup()).id;
    world.addUser('stu', 'stu@cs.byu.edu');
    world.addUser('unv', 'unv@byu.edu', false);
    await transitionQueue(world.deps, await actor('ana'), queueId, 'open');
  });

  it('lets admins edit name, visibility and who can join; hosts cannot', async () => {
    const queue = await updateQueue(world.deps, await actor('ana'), queueId, { name: 'Help desk', visibility: 'private', customerAccess: 'account' });
    expect(queue).toMatchObject({ name: 'Help desk', visibility: 'private', customerAccess: 'account' });
    await expectError(updateQueue(world.deps, await actor('hal'), queueId, { customerAccess: 'guest' }), 400, 'INVALID_INPUT');
  });

  it('limits a queue to verified emails on its domains', async () => {
    await expectError(updateQueue(world.deps, await actor('ana'), queueId, { customerAccess: 'organization_email' }), 400, 'EMAIL_DOMAIN_REQUIRED');
    await updateQueue(world.deps, await actor('ana'), queueId, { customerAccess: 'organization_email', allowedEmailDomains: ['@BYU.edu'] });
    expect((await world.deps.queues.getQueue(queueId))?.allowedEmailDomains).toEqual(['byu.edu']);
    await expectError(joinQueue(world.deps, await actor('cam'), queueId), 403, 'EMAIL_DOMAIN_NOT_ALLOWED');
    await expectError(joinQueue(world.deps, await world.actorFor('unv', false), queueId), 403, 'EMAIL_NOT_VERIFIED');
    await expectError(joinQueue(world.deps, { ...(await actor('cam')), isGuest: true }, queueId, { name: 'G' }), 401, 'ACCOUNT_REQUIRED');
    expect((await joinQueue(world.deps, await actor('stu'), queueId)).entry.status).toBe('waiting');
  });

  it('lets only admins delete a queue, with its entries', async () => {
    await joinQueue(world.deps, await actor('cam'), queueId);
    await expectError(deleteQueue(world.deps, await actor('hal'), queueId), 403, 'FORBIDDEN');
    await deleteQueue(world.deps, await actor('ana'), queueId);
    expect(await world.deps.queues.getQueue(queueId)).toBeNull();
    expect([...world.entries.values()].filter((e) => e.queueId === queueId)).toHaveLength(0);
  });
});

describe('service timing and summary permissions', () => {
  it('starts only called visits, preserves the start on retry and restricts access', async () => {
    const q = await setup();
    await transitionQueue(world.deps, await actor('hal'), q.id, 'open');
    const { entry } = await joinQueue(world.deps, await actor('cam'), q.id);
    await expectError(startService(world.deps, await actor('hal'), entry.id), 409, 'INVALID_ENTRY_TRANSITION');
    await advanceNext(world.deps, await actor('hal'), q.id);
    await expectError(startService(world.deps, await actor('hil'), entry.id), 403, 'FORBIDDEN');
    const started = await startService(world.deps, await actor('hal'), entry.id);
    expect(started.serviceStartedAt).toBeTruthy();
    expect((await startService(world.deps, await actor('hal'), entry.id)).serviceStartedAt).toBe(started.serviceStartedAt);
    await expectError(getDailySummaries(world.deps, await actor('cam'), q.id), 403, 'FORBIDDEN');
    await expectError(getDailySummaries(world.deps, await actor('hil'), q.id), 403, 'FORBIDDEN');
    expect(await getDailySummaries(world.deps, await actor('hal'), q.id)).toEqual([]);
  });
});

// "Close admission" was removed from the app; queues already closed for today must still behave.
describe('queue closed for today (legacy)', () => {
  it('blocks new joins and reopening while allowing existing tickets to finish', async () => {
    const q = await setup();
    await transitionQueue(world.deps, await actor('hal'), q.id, 'open');
    const { entry } = await joinQueue(world.deps, await actor('cam'), q.id);
    await closeForToday(q.id);
    expect((await world.deps.queues.getEntry(entry.id))?.status).toBe('waiting');
    await expectError(joinQueue(world.deps, await actor('cy'), q.id), 409, 'ADMISSION_CLOSED');
    await expectError(transitionQueue(world.deps, await actor('hal'), q.id, 'open'), 403, 'REOPEN_ADMIN_ONLY');
    await advanceNext(world.deps, await actor('hal'), q.id);
    await startService(world.deps, await actor('hal'), entry.id);
    expect((await completeEntry(world.deps, await actor('hal'), entry.id)).status).toBe('completed');
    const saved = (await world.deps.queues.getQueue(q.id))!;
    await world.deps.queues.updateQueue({ ...saved, admissionClosedOn: '2000-01-01' });
    expect((await transitionQueue(world.deps, await actor('hal'), q.id, 'open')).status).toBe('open');
  });
});

describe('per-queue access and deletion', () => {
  let queueId: string;
  beforeEach(async () => {
    queueId = (await setup()).id;
    world.addUser('stu', 'stu@cs.byu.edu');
    world.addUser('unv', 'unv@byu.edu', false);
    await transitionQueue(world.deps, await actor('ana'), queueId, 'open');
  });

  it('lets admins edit name, visibility and who can join; hosts cannot', async () => {
    const queue = await updateQueue(world.deps, await actor('ana'), queueId, { name: 'Help desk', visibility: 'private', customerAccess: 'account' });
    expect(queue).toMatchObject({ name: 'Help desk', visibility: 'private', customerAccess: 'account' });
    await expectError(updateQueue(world.deps, await actor('hal'), queueId, { customerAccess: 'guest' }), 400, 'INVALID_INPUT');
  });

  it('limits a queue to verified emails on its domains', async () => {
    await expectError(updateQueue(world.deps, await actor('ana'), queueId, { customerAccess: 'organization_email' }), 400, 'EMAIL_DOMAIN_REQUIRED');
    await updateQueue(world.deps, await actor('ana'), queueId, { customerAccess: 'organization_email', allowedEmailDomains: ['@BYU.edu'] });
    expect((await world.deps.queues.getQueue(queueId))?.allowedEmailDomains).toEqual(['byu.edu']);
    await expectError(joinQueue(world.deps, await actor('cam'), queueId), 403, 'EMAIL_DOMAIN_NOT_ALLOWED');
    await expectError(joinQueue(world.deps, await world.actorFor('unv', false), queueId), 403, 'EMAIL_NOT_VERIFIED');
    await expectError(joinQueue(world.deps, { ...(await actor('cam')), isGuest: true }, queueId, { name: 'G' }), 401, 'ACCOUNT_REQUIRED');
    expect((await joinQueue(world.deps, await actor('stu'), queueId)).entry.status).toBe('waiting');
  });

  it('lets only admins delete a queue, with its entries', async () => {
    await joinQueue(world.deps, await actor('cam'), queueId);
    await expectError(deleteQueue(world.deps, await actor('hal'), queueId), 403, 'FORBIDDEN');
    await deleteQueue(world.deps, await actor('ana'), queueId);
    expect(await world.deps.queues.getQueue(queueId)).toBeNull();
    expect([...world.entries.values()].filter((e) => e.queueId === queueId)).toHaveLength(0);
  });
});
