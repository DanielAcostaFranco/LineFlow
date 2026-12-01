import { isGoogleAuthEnabled } from '../lib/server/auth';
import { captchaSiteKey } from '../lib/server/captcha';
import type { LayoutServerLoad } from './$types';

export const load = (({ locals }) => ({
	user: locals.user
		? {
				email: locals.user.email,
				name: locals.user.name,
				image: locals.user.image ?? null,
				role: locals.user.role,
				emailVerified: locals.user.emailVerified
			}
		: null,
	googleAuthEnabled: isGoogleAuthEnabled(),
	/** Cloudflare Turnstile site key for guest joins; null skips the widget (development). */
	turnstileSiteKey: captchaSiteKey()
})) satisfies LayoutServerLoad;
