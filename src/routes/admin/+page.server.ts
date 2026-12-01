import { actorFrom } from '../../lib/server/api';
import { getMyOrganization } from '../../lib/server/organization-domain';
import { listQueues } from '../../lib/server/queue-domain';
import { deps } from '../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Data for the admin view: organization, members, pending invitations, and queues. */
export const load: PageServerLoad = async (event) => {
	const actor = actorFrom(event);
	const [overview, queues] = await Promise.all([getMyOrganization(deps, actor), listQueues(deps, actor)]);
	return { ...overview, queues };
};
