import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { acceptMyInvitation } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Signed-in user: accept one of their own invitations and join that organization. */
export const POST = endpoint(async (event) =>
  json({ membership: await acceptMyInvitation(deps, actorFrom(event), param(event, 'invitationId')) }));
