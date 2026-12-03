import { actorFrom } from '../../../lib/server/api';
import { listQueues, type QueueRecord } from '../../../lib/server/queue-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Hosts see the queues assigned to them; admins see every queue in their organization. */
export const load: PageServerLoad = async (event) => {
	const queues = (await listQueues(deps, actorFrom(event))) as (QueueRecord & { waitingCount: number; calledCount: number })[];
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
				avgServiceMinutes: queue.averageServiceMinutes
			})),
		closedCount: queues.filter((queue) => queue.status === 'closed').length
	};
};
