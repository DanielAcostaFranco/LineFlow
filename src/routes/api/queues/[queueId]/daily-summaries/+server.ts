import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { getDailySummaries } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';
export const GET = endpoint(async event =>
  json({ summaries: await getDailySummaries(deps, actorFrom(event), param(event, 'queueId')) }));
