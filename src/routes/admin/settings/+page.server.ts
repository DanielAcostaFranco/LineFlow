import { publicDirectoryOf } from '../../../lib/server/organization-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Settings: the business's name, logo, brand color and whether its code finds it. */
export const load: PageServerLoad = async ({ locals }) => {
	const organization = locals.membership ? await deps.organizations.getOrganization(locals.membership.organizationId) : null;
	return {
		settings: {
			name: organization?.name ?? '',
			publicCode: organization?.publicCode ?? '',
			publicDirectory: publicDirectoryOf(organization),
			logo: organization?.logo ?? null,
			brandColor: organization?.brandColor ?? null
		}
	};
};
