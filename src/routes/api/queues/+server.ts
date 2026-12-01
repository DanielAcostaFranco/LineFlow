import { json } from '@sveltejs/kit';
import { actorFrom, actorOrGuest, body, endpoint } from '#lib/server/api.ts';
import { createQueue, listQueues } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: all org queues. Host: assigned queues. Everyone else (signed out too): public queues that aren't closed. */
export const GET = endpoint(async (event) =>
  json({ queues: await listQueues(deps, await actorOrGuest(event, { allowAnonymous: true })) }));

/** Admin: create a queue (starts stopped). Body: { name, capacity, visibility?, serviceSlots?, averageServiceMinutes?, timezone?, hostIds? }. */
export const POST = endpoint(async (event) =>
  json({ queue: await createQueue(deps, actorFrom(event), await body(event)) }, { status: 201 }));
