import { json } from '@sveltejs/kit';
import { actorFrom, actorOrGuest, body, endpoint, param } from '#lib/server/api.ts';
import { deleteQueue, getQueueDetail, updateQueue } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/**
 * Staff: queue with called/waiting lists. Everyone else (including guests and signed-out
 * visitors): summary with `customerAccess` (how to join) and `myEntry`.
 */
export const GET = endpoint(async (event) =>
  json(await getQueueDetail(deps, await actorOrGuest(event, { allowAnonymous: true }), param(event, 'queueId'))));

/**
 * Host: { capacity?, serviceSlots?, averageServiceMinutes? }. Admin may also send
 * { name?, visibility?, customerAccess?, allowedEmailDomains? }.
 */
export const PATCH = endpoint(async (event) =>
  json({ queue: await updateQueue(deps, actorFrom(event), param(event, 'queueId'), await body(event)) }));

/** Admin: delete the queue and its history. */
export const DELETE = endpoint(async (event) => {
  await deleteQueue(deps, actorFrom(event), param(event, 'queueId'));
  return new Response(null, { status: 204 });
});
