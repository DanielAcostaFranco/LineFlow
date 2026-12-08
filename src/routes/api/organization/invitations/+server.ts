import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint } from '#lib/server/api.ts';
import { sendInvitationEmail } from '#lib/server/email.ts';
import { createInvitation, getMyOrganization } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Admin: pending invitations. */
export const GET = endpoint(async (event) => {
  const overview = await getMyOrganization(deps, actorFrom(event));
  return json({ invitations: 'invitations' in overview ? overview.invitations : [] });
});

/**
 * Admin: invite by email. Body: { email, role }. Emails the invitation and returns the token
 * once, plus `acceptPath` to share another way. `emailSent` is false when the email couldn't
 * be delivered (the link still works).
 */
export const POST = endpoint(async (event) => {
  const actor = actorFrom(event);
  const result = await createInvitation(deps, actor, await body(event));
  const organization = await deps.organizations.getOrganization(result.invitation.organizationId);
  const emailSent = await sendInvitationEmail({
    to: result.invitation.email,
    organizationName: organization?.name ?? 'a business',
    inviterName: event.locals.user?.name,
    role: result.invitation.role,
    url: new URL(result.acceptPath, event.url.origin).href
  });
  return json({ ...result, emailSent }, { status: 201 });
});
