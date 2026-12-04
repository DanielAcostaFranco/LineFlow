import { findBusinessByCode } from '../../lib/server/organization-domain';
import { QueueError } from '../../lib/server/queue-domain';
import { deps } from '../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** /join?code=YVYS7W shows that business's open queues. No login needed. */
export const load: PageServerLoad = async ({ url }) => {
	const code = url.searchParams.get('code')?.trim() ?? '';
	if (!code) return { code, business: null, problem: null };
	try {
		return { code, business: await findBusinessByCode(deps, code), problem: null };
	} catch (error) {
		if (error instanceof QueueError) return { code, business: null, problem: error.message };
		throw error;
	}
};
