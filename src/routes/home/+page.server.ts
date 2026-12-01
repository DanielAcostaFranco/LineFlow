import { redirect } from '@sveltejs/kit';
import { homePathFor, safeRedirectPath } from '../../lib/server/schemas/user';
import type { PageServerLoad } from './$types';

/**
 * Post-login landing: sends each role to its home page (or back to `redirectTo`).
 * Keeps `?verified=1` (from the email link) so the destination can confirm it.
 */
export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.user) redirect(303, '/login');
	let target = safeRedirectPath(url.searchParams.get('redirectTo')) ?? homePathFor(locals.user.role);
	if (url.searchParams.get('verified')) target += `${target.includes('?') ? '&' : '?'}verified=1`;
	redirect(303, target);
};
