import { error } from '@sveltejs/kit';
import { actorFrom } from '../../../../../lib/server/api';
import { qrSvg } from '../../../../../lib/server/qr';
import { getQueueDetail, QueueError } from '../../../../../lib/server/queue-domain';
import { publicDirectoryOf } from '../../../../../lib/server/organization-domain';
import { deps } from '../../../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** A printable sign for the counter: QR code, line name and (if it's searchable) organization code. */
export const load: PageServerLoad = async (event) => {
	try {
		const detail = await getQueueDetail(deps, actorFrom(event), event.params.id);
		if (!('called' in detail)) error(403, 'You are not assigned to this queue.');
		const organization = await deps.organizations.getOrganization(detail.queue.organizationId);
		const url = new URL(`/join/${detail.queue.id}`, event.url.origin).href;
		return {
			queueName: detail.queue.name,
			queueId: detail.queue.id,
			organizationName: organization?.name ?? '',
			// The code only helps when the business lets customers find it that way.
			publicCode: detail.queue.visibility === 'public' && publicDirectoryOf(organization) ? (organization?.publicCode ?? null) : null,
			url,
			qr: await qrSvg(url)
		};
	} catch (e) {
		if (e instanceof QueueError) error(e.status, e.message);
		throw e;
	}
};
