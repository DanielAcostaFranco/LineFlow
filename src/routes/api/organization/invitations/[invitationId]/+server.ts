import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { revokeInvitation } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: revoke a pending invitation. */
export const DELETE = endpoint(async (event) => {
  await revokeInvitation(deps, actorFrom(event), param(event, 'invitationId'));
  return new Response(null, { status: 204 });
});
