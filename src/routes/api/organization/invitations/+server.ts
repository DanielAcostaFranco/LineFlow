import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint } from '#lib/server/api.ts';
import { createInvitation, getMyOrganization } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: pending invitations. */
export const GET = endpoint(async (event) => {
  const overview = await getMyOrganization(deps, actorFrom(event));
  return json({ invitations: 'invitations' in overview ? overview.invitations : [] });
});

/** Admin: invite by email. Body: { email, role }. Returns the token once, plus `acceptPath` to share. */
export const POST = endpoint(async (event) =>
  json(await createInvitation(deps, actorFrom(event), await body(event)), { status: 201 }));
