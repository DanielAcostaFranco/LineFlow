import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { reopenQueue } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: open a closed (or closed-for-today) queue again. Tickets the close ended stay closed. */
export const POST = endpoint(async (event) =>
  json({ queue: await reopenQueue(deps, actorFrom(event), param(event, 'queueId')) }));
