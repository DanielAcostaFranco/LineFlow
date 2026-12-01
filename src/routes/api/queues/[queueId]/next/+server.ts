import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { advanceNext } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host: call the next waiting customer (FIFO). */
export const POST = endpoint(async (event) =>
  json({ entry: await advanceNext(deps, actorFrom(event), param(event, 'queueId')) }));
