import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { completeEntry } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host: mark a called customer as served. */
export const POST = endpoint(async (event) =>
  json({ entry: await completeEntry(deps, actorFrom(event), param(event, 'entryId')) }));
