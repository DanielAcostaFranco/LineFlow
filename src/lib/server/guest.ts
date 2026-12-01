import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { Actor } from './queue-domain';

/**
 * Guests (no account) are identified by a random token in an httpOnly cookie. Only a hash of
 * the token is ever stored, as the entry's `customerId`, so a database leak can't be used to
 * impersonate a guest.
 */
export const GUEST_COOKIE = 'lf_guest';
const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export function guestIdFromToken(token: string): string {
	return `guest_${createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
}

export function guestActor(cookies: Cookies, { create }: { create: boolean }): Actor | null {
	let token = cookies.get(GUEST_COOKIE);
	if (!token || token.length < 32) {
		if (!create) return null;
		token = randomBytes(32).toString('base64url');
		cookies.set(GUEST_COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: GUEST_COOKIE_MAX_AGE });
	}
	return { id: guestIdFromToken(token), role: 'customer', verifiedEmail: false, organizationId: null, isGuest: true };
}
