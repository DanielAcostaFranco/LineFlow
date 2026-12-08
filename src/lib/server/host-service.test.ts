import { beforeEach, describe, expect, it } from 'vitest';
import { createOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import {
  advanceNext, completeEntry, createQueue, getQueueDetail, joinQueue, serviceTiming, startService, transitionQueue,
  type QueueEntry
} from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

let world: ReturnType<typeof createMemoryDeps>;
let queueId: string;
const actor = (id: string) => world.actorFor(id);

beforeEach(async () => {
  world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'hil', 'cam']) world.addUser(id);
  await createOrganization(world.deps, await actor('ana'), { name: 'Student Services' });
  await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com' });
  await inviteAndAccept(world.deps, await actor('ana'), { email: 'hil@example.com' });
  queueId = (await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 5, hostIds: ['hal'], averageServiceMinutes: 7 })).id;
  await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
});

describe('start serving', () => {
  it('records when service starts, once, for called customers only', async () => {
    const { entry } = await joinQueue(world.deps, await actor('cam'), queueId);
    await expect(startService(world.deps, await actor('hal'), entry.id)).rejects.toMatchObject({ code: 'INVALID_ENTRY_TRANSITION' });
    await advanceNext(world.deps, await actor('hal'), queueId);
    const started = await startService(world.deps, await actor('hal'), entry.id);
    expect(started.serviceStartedAt).toBeDefined();
    const again = await startService(world.deps, await actor('hal'), entry.id);
    expect(again.serviceStartedAt).toBe(started.serviceStartedAt);
    expect((await completeEntry(world.deps, await actor('hal'), entry.id)).status).toBe('completed');
  });

  it('is limited to hosts of the queue', async () => {
    const { entry } = await joinQueue(world.deps, await actor('cam'), queueId);
    await advanceNext(world.deps, await actor('hal'), queueId);
    await expect(startService(world.deps, await actor('hil'), entry.id)).rejects.toMatchObject({ status: 403 });
    await expect(startService(world.deps, await actor('cam'), entry.id)).rejects.toMatchObject({ status: 403 });
  });

  it('gives staff the timing and server time with the queue', async () => {
    const detail = await getQueueDetail(world.deps, await actor('hal'), queueId);
    expect(detail).toMatchObject({ timing: { averageMinutes: 7, measured: false, sampleCount: 0 } });
    expect('serverTime' in detail && typeof detail.serverTime).toBe('string');
  });
});

describe('serviceTiming', () => {
  const done = (startMin: number, lengthMin: number, viaCall = false): QueueEntry => {
    const start = new Date(Date.UTC(2026, 0, 1, 9, startMin)).toISOString();
    const end = new Date(Date.UTC(2026, 0, 1, 9, startMin + lengthMin)).toISOString();
    return {
      id: `e${startMin}`, queueId: 'q', customerId: 'c', customerName: 'C', ticketCode: 'T', status: 'completed',
      joinedAt: start, calledAt: start, ...(viaCall ? {} : { serviceStartedAt: start }), completedAt: end
    };
  };

  it('uses the estimate until five services are completed', () => {
    expect(serviceTiming([done(0, 3), done(5, 3)], 6)).toMatchObject({ averageMinutes: 6, measured: false, sampleCount: 2 });
  });

  it('averages the latest completed services, falling back to the call time', () => {
    const entries = [done(0, 2), done(5, 4), done(10, 6), done(15, 4, true), done(20, 4)];
    expect(serviceTiming(entries, 10)).toMatchObject({ averageMinutes: 4, measured: true, sampleCount: 5 });
  });

  it('only keeps the latest 20 samples', () => {
    const entries = [...Array.from({ length: 5 }, (_, i) => done(i, 60)), ...Array.from({ length: 20 }, (_, i) => done(100 + i * 5, 2))];
    expect(serviceTiming(entries, 10).averageMinutes).toBe(2);
  });
});
