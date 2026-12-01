import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { acceptInvitation, previewInvitation } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Signed-in user: see which organization and role an invitation is for. */
export const GET = endpoint(async (event) =>
  json({ invitation: await previewInvitation(deps, actorFrom(event), param(event, 'token')) }));

/** Signed-in user whose email matches the invitation: accept it. */
export const POST = endpoint(async (event) =>
  json({ membership: await acceptInvitation(deps, actorFrom(event), param(event, 'token')) }));
