import { json } from '@sveltejs/kit';
import { actorOrGuest, body, endpoint, param } from '#lib/server/api.ts';
import { rateService } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Customer or guest: rate a finished visit once. Body: { stars: 1-5, comment?: string }. */
export const POST = endpoint(async (event) =>
  json({ entry: await rateService(deps, await actorOrGuest(event), param(event, 'entryId'), await body(event)) }, { status: 201 }));
