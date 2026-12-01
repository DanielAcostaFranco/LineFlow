import { error } from '@sveltejs/kit';
import type { UserRole } from '../schemas/user';

export function requireAuthenticatedUser(locals: App.Locals) {
	if (!locals.user) {
		error(401, 'Authentication required');
	}

	return locals.user;
}

/** Lets the user through when their role is one of `roles`. */
export function requireRole(locals: App.Locals, ...roles: UserRole[]) {
	const user = requireAuthenticatedUser(locals);

	if (!roles.includes(user.role as UserRole)) {
		error(403, 'Forbidden');
	}

	return user;
}
