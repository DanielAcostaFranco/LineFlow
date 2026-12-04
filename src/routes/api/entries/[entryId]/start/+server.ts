import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { startService } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host: start timing a called customer. */
export const POST = endpoint(async (event) =>
  json({ entry: await startService(deps, actorFrom(event), param(event, 'entryId')) }));
