import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint } from '#lib/server/api.ts';
import { transferOwnership } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Owner: make another admin the owner. Body: { userId }. */
export const POST = endpoint(async (event) =>
  json({ organization: await transferOwnership(deps, actorFrom(event), await body(event)) }));
