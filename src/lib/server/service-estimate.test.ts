import { beforeEach, describe, expect, it } from 'vitest';
import { createOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import { createQueue, getQueueDetail, listQueues, transitionQueue } from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

let world: ReturnType<typeof createMemoryDeps>;
let queueId: string;
const actor = (id: string) => world.actorFor(id);

beforeEach(async () => {
  world = createMemoryDeps();
  for (const id of ['ana', 'hal', 'cam']) world.addUser(id);
  await createOrganization(world.deps, await actor('ana'), { name: 'Student Services' });
  await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com' });
  queueId = (await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 5, averageServiceMinutes: 6, hostIds: ['hal'] })).id;
  await transitionQueue(world.deps, await actor('hal'), queueId, 'open');
  // The Mongo store learns the estimate from daily summaries; fake a learned value here.
  world.deps.queues.getServiceEstimate = async () => 0.41015;
});

describe('service estimate vs configured minutes', () => {
  it('keeps the configured minutes for editing and returns the learned estimate separately', async () => {
    const detail = await getQueueDetail(world.deps, await actor('hal'), queueId);
    expect('called' in detail).toBe(true);
    expect(detail.queue).toMatchObject({ averageServiceMinutes: 6, estimatedServiceMinutes: 0.41015 });

    const [listed] = await listQueues(world.deps, await actor('ana'));
    expect(listed).toMatchObject({ averageServiceMinutes: 6, estimatedServiceMinutes: 0.41015 });
  });

  it('gives customers the learned estimate for their wait', async () => {
    const view = await getQueueDetail(world.deps, await actor('cam'), queueId);
    if (!('minutesPerCustomer' in view)) throw new Error('expected the customer view');
    expect(view.minutesPerCustomer).toBe(0.41015);
  });

  it('falls back to the configured minutes when nothing has been learned', async () => {
    delete world.deps.queues.getServiceEstimate;
    const [listed] = await listQueues(world.deps, await actor('ana'));
    expect(listed.estimatedServiceMinutes).toBe(6);
  });
});
