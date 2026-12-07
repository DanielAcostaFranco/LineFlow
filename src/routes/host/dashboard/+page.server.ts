import { actorFrom } from '../../../lib/server/api';
import { listQueues, queueAccess, type QueueRecord } from '../../../lib/server/queue-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Hosts see the queues assigned to them; admins see every queue in their organization. */
export const load: PageServerLoad = async (event) => {
	const actor = actorFrom(event);
	const queues = (await listQueues(deps, actor)) as (QueueRecord & { estimatedServiceMinutes: number; waitingCount: number; calledCount: number })[];
	// Admins edit queues from a dialog here, so they get every setting; queues without their own
	// access setting follow the organization's.
	const organization = actor.organizationId ? await deps.organizations.getOrganization(actor.organizationId) : null;
	return {
		queues: queues
			.filter((queue) => queue.status !== 'closed')
			.map((queue) => ({
				id: queue.id,
				name: queue.name,
				status: queue.status,
				capacity: queue.capacity,
				waitingCount: queue.waitingCount,
				servingCount: queue.calledCount,
				avgServiceMinutes: queue.estimatedServiceMinutes,
				averageServiceMinutes: queue.averageServiceMinutes,
				serviceSlots: queue.serviceSlots,
				visibility: queue.visibility,
				hostIds: queue.hostIds,
				calledCount: queue.calledCount,
				customerAccess: queueAccess(queue, organization),
				allowedEmailDomains: queue.allowedEmailDomains ?? []
			})),
		closedCount: queues.filter((queue) => queue.status === 'closed').length
	};
};
