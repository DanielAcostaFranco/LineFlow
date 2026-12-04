import { error } from '@sveltejs/kit';
import { actorFrom } from '../../../../lib/server/api';
import { qrSvg } from '../../../../lib/server/qr';
import { getQueueDetail, getDailySummaries, QueueError } from '../../../../lib/server/queue-domain';
import { getDailySummaries, getQueueDetail, QueueError } from '../../../../lib/server/queue-domain';
import { deps } from '../../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Staff view of one queue (hosts assigned to it, or any admin of the organization), plus its share link and QR. */
export const load: PageServerLoad = async (event) => {
	try {
		const detail = await getQueueDetail(deps, actorFrom(event), event.params.id);
		if (!('called' in detail)) error(403, 'You are not assigned to this queue.');
		const url = new URL(`/join/${detail.queue.id}`, event.url.origin).href;
		return { detail, summaries: await getDailySummaries(deps, actorFrom(event), event.params.id), share: { url, qr: await qrSvg(url) } };
		const summaries = await getDailySummaries(deps, actorFrom(event), event.params.id);
		return { detail, summaries, share: { url, qr: await qrSvg(url) } };
	} catch (e) {
		if (e instanceof QueueError) error(e.status, e.message);
		throw e;
	}
};
