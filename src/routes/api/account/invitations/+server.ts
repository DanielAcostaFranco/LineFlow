import { json } from '@sveltejs/kit';
import { actorFrom, endpoint } from '#lib/server/api.ts';
import { listMyInvitations } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Signed-in user: pending invitations sent to their (verified) email. */
export const GET = endpoint(async (event) => json({ invitations: await listMyInvitations(deps, actorFrom(event)) }));
