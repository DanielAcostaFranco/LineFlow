import { json } from '@sveltejs/kit';
import { actorFrom, body, endpoint } from '#lib/server/api.ts';
import { createOrganization, getMyOrganization, updateOrganization } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';
import { getAuth } from '#lib/server/auth.ts';

/** The signed-in staff member's organization (admins also get members and pending invitations). */
export const GET = endpoint(async (event) => json(await getMyOrganization(deps, actorFrom(event))));

/** Accounts created this recently already got their link from sign-up. */
const JUST_SIGNED_UP_MS = 10 * 60_000;

/**
 * Register a business: creates the organization and makes the caller its first admin.
 * Body: { name, timezone?, customerAccess? }. An unverified account that signed up a while
 * ago gets a fresh verification link (`verificationEmailSent`); a brand-new one already got it.
 */
export const POST = endpoint(async (event) => {
  const actor = actorFrom(event);
  const organization = await createOrganization(deps, actor, await body(event));
  let verificationEmailSent = false;
  const createdAt = event.locals.user?.createdAt ? new Date(event.locals.user.createdAt).getTime() : 0;
  const justSignedUp = Date.now() - createdAt < JUST_SIGNED_UP_MS;
  if (!actor.verifiedEmail && actor.email && !justSignedUp) {
    try {
      const auth = await getAuth();
      await auth.api.sendVerificationEmail({
        body: { email: actor.email, callbackURL: '/admin?verified=1' },
        headers: event.request.headers
      });
      verificationEmailSent = true;
    } catch (error) {
      // The organization exists either way; the admin can resend from the banner.
      console.error('Could not send verification email', error);
    }
  }
  return json({ organization, verificationEmailSent }, { status: 201 });
});

/** Admin: { name?, timezone?, customerAccess?: 'guest' | 'account' | 'verified_account' }. */
export const PATCH = endpoint(async (event) =>
  json({ organization: await updateOrganization(deps, actorFrom(event), await body(event)) }));
