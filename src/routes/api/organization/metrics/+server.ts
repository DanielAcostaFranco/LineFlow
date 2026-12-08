import { json } from '@sveltejs/kit';
import { actorFrom, endpoint } from '#lib/server/api.ts';
import { getMetricsReport, metricsQueryFromSearch } from '#lib/server/admin-metrics.ts';
import { deps } from '#lib/server/queue-repository.ts';

/**
 * Admin: metrics report. Query: from, to (YYYY-MM-DD, business timezone; default last 7 days),
 * groupBy (hour | day | week | month), queueId (optional, default every queue).
 */
export const GET = endpoint(async (event) =>
  json(await getMetricsReport(deps, actorFrom(event), metricsQueryFromSearch(event.url.searchParams))));
