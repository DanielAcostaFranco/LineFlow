import { actorFrom } from '../../../lib/server/api';
import { getMetricsReport, metricsQueryFromSearch } from '../../../lib/server/admin-metrics';
import { QueueError } from '../../../lib/server/queue-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Metrics: customers, waits and peak times over a date range. Filters live in the URL. */
export const load: PageServerLoad = async (event) => {
	const actor = actorFrom(event);
	try {
		return { report: await getMetricsReport(deps, actor, metricsQueryFromSearch(event.url.searchParams)), problem: null };
	} catch (cause) {
		if (!(cause instanceof QueueError) || (cause.status !== 400 && cause.status !== 404)) throw cause;
		// Bad filters in the URL: show the default report with the problem explained.
		return { report: await getMetricsReport(deps, actor, {}), problem: cause.message };
	}
};
