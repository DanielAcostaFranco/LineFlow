import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { transitionQueue } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host: stop the queue (no new joins; people in line keep their place). */
export const POST = endpoint(async (event) =>
  json({ queue: await transitionQueue(deps, actorFrom(event), param(event, 'queueId'), 'paused') }));
