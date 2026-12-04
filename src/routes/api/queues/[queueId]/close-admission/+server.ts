import { json } from '@sveltejs/kit';
import { actorFrom, endpoint, param } from '#lib/server/api.ts';
import { closeAdmission } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';
export const POST = endpoint(async event => json({ queue: await closeAdmission(deps, actorFrom(event), param(event, 'queueId')) }));
