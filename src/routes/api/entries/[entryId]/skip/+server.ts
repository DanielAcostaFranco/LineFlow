import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { removeEntry } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host: shortcut for POST /remove with { reason: 'skipped' }. */
export const POST = endpoint(async (event) =>
  json({ entry: await removeEntry(deps, actorFrom(event), param(event, 'entryId'), 'skipped') }));
