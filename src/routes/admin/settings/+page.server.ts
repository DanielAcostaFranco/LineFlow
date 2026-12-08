import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Settings: the business's name, logo and brand color. */
export const load: PageServerLoad = async ({ locals }) => {
	const organization = locals.membership ? await deps.organizations.getOrganization(locals.membership.organizationId) : null;
	return {
		settings: {
			name: organization?.name ?? '',
			publicCode: organization?.publicCode ?? '',
			logo: organization?.logo ?? null,
			brandColor: organization?.brandColor ?? null
		}
	};
};
