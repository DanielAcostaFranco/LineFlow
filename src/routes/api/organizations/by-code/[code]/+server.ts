import { json } from '@sveltejs/kit';
import { endpoint, param } from '#lib/server/api.ts';
import { findBusinessByCode } from '#lib/server/organization-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';

/** Public (no login): a business by its organization code, with its open public queues. */
export const GET = endpoint(async (event) => json(await findBusinessByCode(deps, param(event, 'code'))));
