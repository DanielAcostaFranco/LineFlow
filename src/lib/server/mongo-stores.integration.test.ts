import { randomUUID } from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMongoOrganizationRepository, createMongoQueueRepository, ensureIndexes } from './mongo-stores';
import type { QueueEntry, QueueRecord } from './queue-domain';

/**
 * Opt-in: runs against a real MongoDB in a throwaway database that is dropped afterwards.
 *   MONGODB_TEST_URI="mongodb://..." npx vitest run src/lib/server/mongo-stores.integration.test.ts
 */
const uri = process.env.MONGODB_TEST_URI;

describe.skipIf(!uri)('MongoDB stores (integration)', () => {
  let client: MongoClient;
  let db: Db;

  beforeAll(async () => {
    client = new MongoClient(uri!);
    db = client.db(`lineflow_it_${Date.now()}`);
    await ensureIndexes(db);
  }, 30_000);

  afterAll(async () => {
    // Drop collections one by one (removes the database) since Atlas users often can't dropDatabase.
    for (const { name } of (await db?.listCollections({}, { nameOnly: true }).toArray()) ?? []) {
      await db.collection(name).drop();
    }
    await client?.close();
  });

  const queue = (): QueueRecord => ({
    id: randomUUID(), organizationId: 'org', createdBy: 'ana', hostIds: ['hal'], name: 'Q', visibility: 'public',
    status: 'open', capacity: 5, serviceSlots: 1, averageServiceMinutes: 5, timezone: 'UTC', ticketDay: '2026-01-01',
    nextTicketNumber: 1, privateLinkVersion: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  });
  const entry = (queueId: string, customerId: string): QueueEntry => ({
    id: randomUUID(), queueId, customerId, customerName: customerId, ticketCode: 'X', status: 'waiting', joinedAt: new Date().toISOString()
  });

  it('round-trips queues and finds them by host', async () => {
    const repo = createMongoQueueRepository(db);
    const q = queue();
    await repo.createQueue(q);
    expect(await repo.getQueue(q.id)).toEqual(q);
    expect((await repo.listQueuesForHost('org', 'hal')).map((x) => x.id)).toContain(q.id);
    await repo.removeHostFromQueues('org', 'hal');
    expect((await repo.getQueue(q.id))?.hostIds).toEqual([]);
  });

  it('hands out unique ticket numbers under concurrency and resets each day', async () => {
    const repo = createMongoQueueRepository(db);
    const q = queue();
    await repo.createQueue(q);
    const numbers = await Promise.all(Array.from({ length: 20 }, () => repo.claimTicketNumber(q.id, '2026-01-01')));
    expect([...numbers].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(await repo.claimTicketNumber(q.id, '2026-01-02')).toBe(1);
    expect(await repo.claimTicketNumber(q.id, '2026-01-02')).toBe(2);
  });

  it('allows only one active entry per customer per queue', async () => {
    const repo = createMongoQueueRepository(db);
    const q = queue();
    await repo.createQueue(q);
    const first = entry(q.id, 'cam');
    await repo.createEntry(first);
    await expect(repo.createEntry(entry(q.id, 'cam'))).rejects.toMatchObject({ code: 'ALREADY_JOINED' });
    expect((await repo.findActiveEntry(q.id, 'cam'))?.id).toBe(first.id);
    await repo.updateEntry({ ...first, status: 'no_show' });
    expect(await repo.findActiveEntry(q.id, 'cam')).toBeNull();
    await repo.createEntry(entry(q.id, 'cam'));
    expect(await repo.countActiveEntries([q.id])).toEqual({ [q.id]: { waiting: 1, called: 0 } });
    expect(await repo.getEntry(first.id)).not.toHaveProperty('activeKey');
  });

  it('aggregates only selected queues, retaining old waiting tickets and valid call durations', async () => {
    const repo = createMongoQueueRepository(db);
    const q = queue();
    const other = queue();
    await repo.createQueue(q);
    await repo.createQueue(other);
    await repo.createEntry({ ...entry(q.id, 'old'), joinedAt: '2026-03-08T06:00:00.000Z' });
    await repo.createEntry({ ...entry(q.id, 'done'), status: 'completed', joinedAt: '2026-03-08T06:50:00.000Z',
      calledAt: '2026-03-08T07:10:00.000Z', completedAt: '2026-03-08T08:00:00.000Z' });
    await repo.createEntry({ ...entry(q.id, 'bad'), status: 'completed', joinedAt: '2026-03-08T08:00:00.000Z',
      calledAt: '2026-03-08T07:30:00.000Z' });
    await repo.createEntry({ ...entry(other.id, 'other'), joinedAt: '2026-03-08T07:00:00.000Z' });
    expect(await repo.aggregateAdminMetrics([q.id], '2026-03-08T07:00:00.000Z', '2026-03-08T09:00:00.000Z')).toEqual([{
      queueId: q.id, waiting: 1, called: 0, oldestWaitingAt: '2026-03-08T06:00:00.000Z',
      joinedToday: 1, completedToday: 1, noShowToday: 0, skippedToday: 0, leftToday: 0,
      waitMilliseconds: 1_200_000, waitSamples: 1
    }]);
  });

  it('reads daily summaries only for the requested organization and queue business dates', async () => {
    const repo = createMongoQueueRepository(db);
    const q = queue();
    const other = { ...queue(), organizationId: 'other' };
    await repo.createQueue(q);
    await repo.createQueue(other);
    await repo.createEntry({ ...entry(q.id, 'summary'), status: 'completed', joinedAt: '2026-03-08T07:00:00.000Z',
      calledAt: '2026-03-08T07:05:00.000Z', serviceStartedAt: '2026-03-08T07:06:00.000Z',
      completedAt: '2026-03-08T07:16:00.000Z' });
    await repo.createEntry({ ...entry(other.id, 'summary-other'), joinedAt: '2026-03-08T07:00:00.000Z' });
    const rows = await repo.listAdminDailySummaries('org', [
      { queueId: q.id, businessDate: '2026-03-08' }, { queueId: other.id, businessDate: '2026-03-08' }
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ queueId: q.id, organizationId: 'org', timedServiceCount: 1, totalServiceSeconds: 600 });
    expect(await repo.listAdminDailySummaries('org', [])).toEqual([]);
  });

  it('allows only one active organization membership per user', async () => {
    const repo = createMongoOrganizationRepository(db);
    const member = { organizationId: 'org', userId: 'u1', role: 'host' as const, status: 'active' as const, addedBy: 'ana', createdAt: '', updatedAt: '' };
    await repo.createMember({ id: randomUUID(), ...member });
    await expect(repo.createMember({ id: randomUUID(), ...member, organizationId: 'other' })).rejects.toMatchObject({ code: 'ALREADY_IN_ORGANIZATION' });
    const active = (await repo.getActiveMembership('u1'))!;
    await repo.updateMember({ ...active, status: 'revoked' });
    await repo.createMember({ id: randomUUID(), ...member, organizationId: 'other' });
    expect((await repo.getActiveMembership('u1'))?.organizationId).toBe('other');
  });
  it('persists summaries atomically and does not double-count concurrent completions', async () => {
    const repo = createMongoQueueRepository(db);
    const q = queue();
    await repo.createQueue(q);
    const person = entry(q.id, 'timed');
    await repo.createEntry(person);
    const ended = new Date().toISOString();
    const started = new Date(Date.now() - 60000).toISOString();
    const completed = { ...person, status: 'completed' as const, calledAt: person.joinedAt, serviceStartedAt: started, completedAt: ended };
    await Promise.all([repo.updateEntry(completed), repo.updateEntry(completed)]);
    const reopened = createMongoQueueRepository(db);
    const summary = (await reopened.getDailySummaries!(q.id)).find(s => s.totalPeopleServed > 0)!;
    expect(summary.totalPeopleServed).toBe(1);
    expect(summary.timedServiceCount).toBe(1);
    expect(summary.totalServiceSeconds).toBeCloseTo(60, 0);
    expect(await db.collection('queueDailySummaries').countDocuments({ queueId: q.id, businessDate: summary.businessDate })).toBe(1);
    await expect(repo.updateEntry({ ...person, status: 'called' })).rejects.toMatchObject({ code: 'INVALID_ENTRY_TRANSITION' });
  });

});
