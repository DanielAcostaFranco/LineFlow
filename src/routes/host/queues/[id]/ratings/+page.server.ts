import { error } from '@sveltejs/kit';
import { actorFrom } from '../../../../../lib/server/api';
import { listRatings, QueueError } from '../../../../../lib/server/queue-domain';
import { deps } from '../../../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Customer ratings of one queue, with filters (?range=today|7d|30d|all, ?stars=1-5, ?comments=1) and pages (?page=2). */
export const load: PageServerLoad = async (event) => {
	const params = event.url.searchParams;
	try {
		return await listRatings(deps, actorFrom(event), event.params.id, {
			range: params.get('range') || undefined,
			stars: params.get('stars') || undefined,
			withComments: params.get('comments') === '1',
			page: params.get('page') || undefined
		});
	} catch (e) {
		if (e instanceof QueueError) error(e.status, e.status === 400 ? 'That filter isn’t valid.' : e.message);
		throw e;
	}
};
