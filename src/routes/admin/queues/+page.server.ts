import { actorFrom } from '../../../lib/server/api';
import { adminQueues } from '../../../lib/server/admin-pages';
import { getMyOrganization } from '../../../lib/server/organization-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Queues: every queue, plus the team so hosts can be assigned. */
export const load: PageServerLoad = async (event) => {
	const actor = actorFrom(event);
	const [queues, overview] = await Promise.all([adminQueues(actor), getMyOrganization(deps, actor)]);
	return { queues, members: 'members' in overview ? overview.members : [] };
};
