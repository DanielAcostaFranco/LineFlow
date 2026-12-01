import { requirePageRole } from '../../lib/server/auth/page-guards';
import type { LayoutServerLoad } from './$types';

/** Every /host page requires a host or an admin (admins can run all of their queues). */
export const load: LayoutServerLoad = ({ locals, url }) => {
	const user = requirePageRole(locals, url, 'host', 'admin');
	return {
		staff: { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: user.emailVerified }
	};
};
