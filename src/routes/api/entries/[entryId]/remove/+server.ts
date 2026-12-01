import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint, param } from '#lib/server/api.ts';
import { removeEntry } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host: remove a waiting or called customer. Body: { reason: 'no_show' | 'skipped' }. */
export const POST = endpoint(async (event) => {
  const input = await body(event);
  const reason = input && typeof input === 'object' && 'reason' in input ? input.reason : undefined;
  return json({ entry: await removeEntry(deps, actorFrom(event), param(event, 'entryId'), reason) });
});
