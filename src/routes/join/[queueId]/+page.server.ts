import { error } from '@sveltejs/kit';
import { actorOrGuest } from '../../../lib/server/api';
import { getQueueDetail, QueueError } from '../../../lib/server/queue-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/**
 * The customer page for one queue (the link and QR code point here). Anyone can open it;
 * staff opening their own queue's link see it as a customer would.
 */
export const load: PageServerLoad = async (event) => {
	try {
		const actor = await actorOrGuest(event, { allowAnonymous: true });
		let detail = await getQueueDetail(deps, actor, event.params.queueId);
		if ('called' in detail) {
			detail = await getQueueDetail(deps, { ...actor, role: 'customer', organizationId: null }, event.params.queueId);
		}
		if ('called' in detail) error(500, 'Unexpected staff view.');
		return { detail, brand: { color: detail.organization.brandColor } };
	} catch (e) {
		if (e instanceof QueueError) error(e.status, e.status === 404 ? 'This line doesn’t exist. Check the link or code.' : e.message);
		throw e;
	}
};
