import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint, param } from '#lib/server/api.ts';
import { assignHosts } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: replace the hosts assigned to a queue. Body: { hostIds: string[] }. */
export const PUT = endpoint(async (event) =>
  json({ queue: await assignHosts(deps, actorFrom(event), param(event, 'queueId'), await body(event)) }));
