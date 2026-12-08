import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { declineMyInvitation } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Signed-in user: decline one of their own invitations. */
export const POST = endpoint(async (event) => {
  await declineMyInvitation(deps, actorFrom(event), param(event, 'invitationId'));
  return new Response(null, { status: 204 });
});
