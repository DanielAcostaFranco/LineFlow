import { requirePageRole } from '../../lib/server/auth/page-guards';
import type { LayoutServerLoad } from './$types';

/** Every /admin page requires an organization admin. */
export const load: LayoutServerLoad = ({ locals, url }) => {
	const user = requirePageRole(locals, url, 'admin');
	return {
		staff: { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: user.emailVerified }
	};
};
