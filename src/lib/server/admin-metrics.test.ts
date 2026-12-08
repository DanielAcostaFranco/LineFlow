import { describe, expect, it } from 'vitest';
import { createOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import { createQueue, type QueueEntry } from './queue-domain';
import { getAdminMetrics } from './admin-metrics';
import { createMemoryDeps } from './testing/memory-stores';
import type { QueueDailySummary } from './queue-daily-summaries';

async function setup() {
  const world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'zed']) world.addUser(id);
  await createOrganization(world.deps, await world.actorFor('ana'), { name: 'Our org', timezone: 'America/Denver' });
  await inviteAndAccept(world.deps, await world.actorFor('ana'), { email: 'hal@example.com', role: 'host' });
  const queue = await createQueue(world.deps, await world.actorFor('ana'), { name: 'Our queue', capacity: 10 });
  await createOrganization(world.deps, await world.actorFor('zed'), { name: 'Other org', timezone: 'America/Denver' });
  const other = await createQueue(world.deps, await world.actorFor('zed'), { name: 'Other queue', capacity: 10 });
  return { world, queue, other };
}

function entry(id: string, queueId: string, values: Partial<QueueEntry>): QueueEntry {
  return { id, queueId, customerId: id, customerName: id, ticketCode: id, status: 'waiting', joinedAt: '2026-03-08T06:00:00.000Z', ...values };
}

describe('admin operations metrics', () => {
  it('uses weighted daily summary timings for each queue’s local business day only', async () => {
    const { world, queue, other } = await setup();
    const second = await createQueue(world.deps, await world.actorFor('ana'), { name: 'West', capacity: 10, timezone: 'America/Los_Angeles' });
    const summary = (queueId: string, organizationId: string, businessDate: string, count: number, seconds: number): QueueDailySummary => ({
      _id: `${queueId}:${businessDate}`, queueId, organizationId, businessDate, timezone: 'America/Denver', status: 'draft',
      totalPeopleServed: count, timedServiceCount: count, totalServiceSeconds: seconds,
      averageServiceSeconds: count ? seconds / count : null, peakWaitingCount: 0, peakFirstOccurredAt: null,
      openingEstimateSeconds: 300, estimateSourceDate: null, createdAt: '', updatedAt: '', finalizedAt: null
    });
    world.dailySummaries.set('one', summary(queue.id, queue.organizationId, '2026-03-08', 1, 600));
    world.dailySummaries.set('two', summary(second.id, second.organizationId, '2026-03-07', 3, 900));
    world.dailySummaries.set('old', summary(queue.id, queue.organizationId, '2026-03-07', 20, 60000));
    world.dailySummaries.set('other', summary(other.id, other.organizationId, '2026-03-08', 1, 60000));
    const result = await getAdminMetrics(world.deps, await world.actorFor('ana'), new Date('2026-03-08T07:30:00.000Z'));
    expect(result.averageServiceMinutes).toBe(6.25);
    expect(result.timedServiceCount).toBe(4);
  });

  it('does not present a partial service average if a queue summary is missing', async () => {
    const { world } = await setup();
    const result = await getAdminMetrics(world.deps, await world.actorFor('ana'), new Date('2026-03-08T09:00:00.000Z'));
    expect(result.averageServiceMinutes).toBeNull();
    expect(result.serviceSummaryComplete).toBe(false);
  });

  it('uses the organization day, includes older waiting tickets and excludes other organizations', async () => {
    const { world, queue, other } = await setup();
    const records = [
      entry('old-wait', queue.id, {}),
      entry('called', queue.id, { status: 'called', joinedAt: '2026-03-08T06:50:00.000Z', calledAt: '2026-03-08T07:10:00.000Z' }),
      entry('done', queue.id, { status: 'completed', joinedAt: '2026-03-08T07:00:00.000Z', calledAt: '2026-03-08T07:30:00.000Z', completedAt: '2026-03-08T08:00:00.000Z' }),
      entry('no-show', queue.id, { status: 'no_show', noShowAt: '2026-03-08T08:10:00.000Z' }),
      entry('skip', queue.id, { status: 'skipped', skippedAt: '2026-03-08T08:15:00.000Z' }),
      entry('left', queue.id, { status: 'left', leftAt: '2026-03-08T08:20:00.000Z' }),
      entry('yesterday', queue.id, { status: 'completed', completedAt: '2026-03-08T06:59:59.000Z' }),
      entry('other-org', other.id, { status: 'completed', completedAt: '2026-03-08T08:00:00.000Z' })
    ];
    for (const record of records) await world.deps.queues.createEntry(record);

    const metrics = await getAdminMetrics(world.deps, await world.actorFor('ana'), new Date('2026-03-08T09:00:00.000Z'));
    expect(metrics).toMatchObject({
      waiting: 1, called: 1, longestWaitMinutes: 180, completedToday: 1, joinedToday: 1,
      noShowToday: 1, skippedToday: 1, leftToday: 1, averageWaitMinutes: 25
    });
    expect(metrics.queueWaitMinutes).toEqual({ [queue.id]: 180 });
    expect(JSON.stringify(metrics)).not.toContain('other-org');
  });

  it('returns empty states without inventing timing data', async () => {
    const { world } = await setup();
    const metrics = await getAdminMetrics(world.deps, await world.actorFor('ana'), new Date('2026-11-01T08:00:00.000Z'));
    expect(metrics).toMatchObject({ waiting: 0, called: 0, completedToday: 0, averageWaitMinutes: null, longestWaitMinutes: null });
  });

  it('uses the correct midnight on a daylight-saving fall-back day', async () => {
    const { world, queue } = await setup();
    await world.deps.queues.createEntry(entry('before-midnight', queue.id, { status: 'completed', completedAt: '2026-11-01T05:59:59.000Z' }));
    await world.deps.queues.createEntry(entry('at-midnight', queue.id, { status: 'completed', completedAt: '2026-11-01T06:00:00.000Z' }));
    const metrics = await getAdminMetrics(world.deps, await world.actorFor('ana'), new Date('2026-11-01T10:00:00.000Z'));
    expect(metrics.completedToday).toBe(1);
  });

  it('rejects non-admin access', async () => {
    const { world } = await setup();
    await expect(getAdminMetrics(world.deps, await world.actorFor('hal'))).rejects.toMatchObject({ status: 403 });
  });
});
