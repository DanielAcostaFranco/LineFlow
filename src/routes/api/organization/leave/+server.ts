import { actorFrom, endpoint } from '#lib/server/api.ts';
import { leaveOrganization } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Host or admin (not the owner): leave the organization and all queue assignments. */
export const POST = endpoint(async (event) => {
  await leaveOrganization(deps, actorFrom(event));
  return new Response(null, { status: 204 });
});
