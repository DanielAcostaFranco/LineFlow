import { requirePageRole } from '../../lib/server/auth/page-guards';
import { publicDirectoryOf } from '../../lib/server/organization-domain';
import { deps } from '../../lib/server/queue-repository';
import type { LayoutServerLoad } from './$types';

/** Every /admin page requires an organization admin. The shell shows the business on every page. */
export const load: LayoutServerLoad = async ({ locals, url }) => {
	const user = requirePageRole(locals, url, 'admin');
	const organization = locals.membership ? await deps.organizations.getOrganization(locals.membership.organizationId) : null;
	return {
		staff: { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: user.emailVerified },
		business: { name: organization?.name ?? '', publicCode: organization?.publicCode ?? '', publicDirectory: publicDirectoryOf(organization) }
	};
};
