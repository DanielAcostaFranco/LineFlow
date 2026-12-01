import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint } from '#lib/server/api.ts';
import { addMember, listMembers } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: list hosts and admins. */
export const GET = endpoint(async (event) => json({ members: await listMembers(deps, actorFrom(event)) }));

/** Admin: add someone who already has an account. Body: { email, role: 'host' | 'admin' }. */
export const POST = endpoint(async (event) =>
  json({ member: await addMember(deps, actorFrom(event), await body(event)) }, { status: 201 }));
