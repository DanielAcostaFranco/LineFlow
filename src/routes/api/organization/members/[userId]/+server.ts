import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint, param } from '#lib/server/api.ts';
import { changeMemberRole, removeMember } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: change a member's role. Body: { role: 'host' | 'admin' }. */
export const PATCH = endpoint(async (event) =>
  json({ member: await changeMemberRole(deps, actorFrom(event), param(event, 'userId'), await body(event)) }));

/** Admin: remove a member from the organization and all of their queue assignments. */
export const DELETE = endpoint(async (event) => {
  await removeMember(deps, actorFrom(event), param(event, 'userId'));
  return new Response(null, { status: 204 });
});
