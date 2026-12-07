import { actorFrom } from '../../lib/server/api';
import { getMyOrganization } from '../../lib/server/organization-domain';
import { listQueues, organizationRatings, type QueueRecord } from '../../lib/server/queue-domain';
import { deps } from '../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Data for the admin view: organization, members, pending invitations, queues and their ratings. */
export const load: PageServerLoad = async (event) => {
	const actor = actorFrom(event);
	const [overview, queues, ratings] = await Promise.all([getMyOrganization(deps, actor), listQueues(deps, actor), organizationRatings(deps, actor)]);
	// Older queues have no access setting of their own: show the organization's.
	const fallback = overview.organization.customerAccess;
	return {
		...overview,
		ratings,
		queues: (queues as (QueueRecord & { estimatedServiceMinutes: number; waitingCount: number; calledCount: number })[]).map((queue) => ({
			...queue,
			customerAccess: queue.customerAccess ?? fallback,
			allowedEmailDomains: queue.allowedEmailDomains ?? []
		}))
	};
};
