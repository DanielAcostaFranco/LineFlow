import { actorFrom } from '../../lib/server/api';
import { adminQueues } from '../../lib/server/admin-pages';
import { getAdminMetrics } from '../../lib/server/admin-metrics';
import { deps } from '../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Overview: what's happening today across every queue. */
export const load: PageServerLoad = async (event) => {
	const actor = actorFrom(event);
	const [queues, metrics] = await Promise.all([
		adminQueues(actor),
		getAdminMetrics(deps, actor).catch((error: unknown) => {
			console.error('Unable to load admin operations metrics:', error);
			return null;
		})
	]);
	return { queues, metrics };
};
