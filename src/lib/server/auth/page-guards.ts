import { error, redirect } from '@sveltejs/kit';
import type { UserRole } from '../schemas/user';

/**
 * Guard for pages (not API routes): signed-out visitors are sent to /login and brought
 * back afterwards; signed-in users without one of `roles` get a 403.
 */
export function requirePageRole(locals: App.Locals, url: URL, ...roles: UserRole[]) {
	if (!locals.user) {
		redirect(303, `/login?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
	}
	if (!roles.includes(locals.user.role as UserRole)) {
		error(403, 'You do not have access to this page.');
	}
	return locals.user;
}
