import { beforeEach, describe, expect, it } from 'vitest';
import { addMember, createOrganization } from './organization-domain';
import { advanceNext, completeEntry, createQueue, getQueueDetail, joinQueue, listRatings, rateService, transitionQueue } from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

let world: ReturnType<typeof createMemoryDeps>;
let queueId: string;
const actor = (id: string) => world.actorFor(id);

async function servedTicket(customer: string) {
  const { entry } = await joinQueue(world.deps, await actor(customer), queueId);
  await advanceNext(world.deps, await actor('hal'), queueId);
  await completeEntry(world.deps, await actor('hal'), entry.id);
  return entry.id;
}

beforeEach(async () => {
  world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'cam', 'dee']) world.addUser(id);
  await createOrganization(world.deps, await actor('ana'), { name: 'Student Services' });
  await addMember(world.deps, await actor('ana'), { email: 'hal@example.com' });
  queueId = (await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 5, hostIds: ['hal'] })).id;
  await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
});

describe('rating a visit', () => {
  it('lets the customer rate a finished visit once, with an optional comment', async () => {
    const id = await servedTicket('cam');
    const rated = await rateService(world.deps, await actor('cam'), id, { stars: 5, comment: '  Super quick!  ' });
    expect(rated.rating).toMatchObject({ stars: 5, comment: 'Super quick!' });
    await expect(rateService(world.deps, await actor('cam'), id, { stars: 1 })).rejects.toMatchObject({ code: 'ALREADY_RATED' });
  });

  it('only allows the visit’s own customer, after being served', async () => {
    const { entry } = await joinQueue(world.deps, await actor('cam'), queueId);
    await expect(rateService(world.deps, await actor('cam'), entry.id, { stars: 4 })).rejects.toMatchObject({ code: 'NOT_COMPLETED' });
    await advanceNext(world.deps, await actor('hal'), queueId);
    await completeEntry(world.deps, await actor('hal'), entry.id);
    await expect(rateService(world.deps, await actor('dee'), entry.id, { stars: 4 })).rejects.toMatchObject({ status: 403 });
  });

  it('rejects stars outside 1-5 and long comments', async () => {
    const id = await servedTicket('cam');
    await expect(rateService(world.deps, await actor('cam'), id, { stars: 0 })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(rateService(world.deps, await actor('cam'), id, { stars: 6 })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(rateService(world.deps, await actor('cam'), id, { stars: 3, comment: 'x'.repeat(501) })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('shows staff the average and latest comments', async () => {
    await rateService(world.deps, await actor('cam'), await servedTicket('cam'), { stars: 5, comment: 'Great' });
    await rateService(world.deps, await actor('dee'), await servedTicket('dee'), { stars: 4 });
    const detail = await getQueueDetail(world.deps, await actor('hal'), queueId);
    expect('ratings' in detail && detail.ratings).toMatchObject({ average: 4.5, count: 2 });
    expect('ratings' in detail && detail.ratings?.recent.map((r) => r.stars).sort()).toEqual([4, 5]);
  });
});

describe('ratings page', () => {
  async function rateMany(starsList: number[]) {
    for (const [i, stars] of starsList.entries()) {
      const id = await servedTicket('cam');
      await rateService(world.deps, await actor('cam'), id, i % 2 ? { stars } : { stars, comment: `Visit ${i}` });
    }
  }

  it('lists every rating newest first, 20 per page, with counts per star', async () => {
    await rateMany(Array.from({ length: 25 }, (_, i) => (i % 5) + 1));
    const first = await listRatings(world.deps, await actor('hal'), queueId, {});
    expect(first).toMatchObject({ page: 1, totalPages: 2, matchingCount: 25, summary: { count: 25, byStars: [5, 5, 5, 5, 5] } });
    expect(first.items).toHaveLength(20);
    const second = await listRatings(world.deps, await actor('hal'), queueId, { page: '2' });
    expect(second.items).toHaveLength(5);
    const times = [...first.items, ...second.items].map((r) => r.ratedAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it('filters by stars and by comments', async () => {
    await rateMany([5, 5, 1, 4]);
    expect((await listRatings(world.deps, await actor('hal'), queueId, { stars: '5' })).matchingCount).toBe(2);
    const withComments = await listRatings(world.deps, await actor('hal'), queueId, { withComments: true });
    expect(withComments.items.every((r) => r.comment)).toBe(true);
    expect(withComments.matchingCount).toBe(2);
  });

  it('is only for staff of the queue', async () => {
    await expect(listRatings(world.deps, await actor('cam'), queueId, {})).rejects.toMatchObject({ status: 403 });
  });
});
