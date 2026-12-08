import { acceptInvitation, createInvitation, type MemberRole, type OrganizationDeps } from '../organization-domain';
import type { Actor } from '../queue-domain';

/**
 * Test setup: an admin invites an existing account and that person accepts, which is the
 * only way into an organization someone else created.
 */
export async function inviteAndAccept(
  deps: OrganizationDeps, admin: Actor, input: { email: string; role?: MemberRole }
) {
  const { token } = await createInvitation(deps, admin, input);
  const user = await deps.users.findByEmail(input.email);
  if (!user) throw new Error(`No test user with email ${input.email}`);
  const invitee: Actor = { id: user.id, name: user.name, email: user.email, verifiedEmail: true, role: 'customer', organizationId: null };
  return { userId: user.id, ...(await acceptInvitation(deps, invitee, token)) };
}
