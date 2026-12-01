import { json } from '@sveltejs/kit';
import { actorOrGuest, endpoint, param } from '#lib/server/api.ts';
import { getEntry, leaveQueue } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Customer or guest: own ticket with live position. Staff: any ticket in their queues. */
export const GET = endpoint(async (event) => json({ entry: await getEntry(deps, await actorOrGuest(event), param(event, 'entryId')) }));

/** Customer or guest: leave the queue. */
export const DELETE = endpoint(async (event) =>
  json({ entry: await leaveQueue(deps, await actorOrGuest(event), param(event, 'entryId')) }));
