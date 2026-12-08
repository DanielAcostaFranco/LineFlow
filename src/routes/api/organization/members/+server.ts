import { json } from '@sveltejs/kit';
import { actorFrom, endpoint } from '#lib/server/api.ts';
import { listMembers } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/**
 * Admin: list hosts and admins. Nobody is added from here: people join by accepting an
 * invitation (`POST /api/organization/invitations`), whether or not they already have an account.
 */
export const GET = endpoint(async (event) => json({ members: await listMembers(deps, actorFrom(event)) }));
