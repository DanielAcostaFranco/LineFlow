import { actorFrom } from '../../../lib/server/api';
import { getMyOrganization } from '../../../lib/server/organization-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Team: members, roles and pending invitations. */
export const load: PageServerLoad = async (event) => {
	const overview = await getMyOrganization(deps, actorFrom(event));
	return {
		members: 'members' in overview ? overview.members : [],
		invitations: 'invitations' in overview ? overview.invitations : []
	};
};
