import { actorFrom } from '../../../lib/server/api';
import { previewInvitation } from '../../../lib/server/organization-domain';
import { QueueError } from '../../../lib/server/queue-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const actor = event.locals.user ? actorFrom(event) : null;
	try {
		return {
			invitation: await previewInvitation(deps, actor, event.params.token),
			problem: null,
			signedInEmail: event.locals.user?.email ?? null,
			alreadyInOrganization: Boolean(event.locals.membership)
		};
	} catch (error) {
		if (!(error instanceof QueueError)) throw error;
		return {
			invitation: null,
			problem: { code: error.code, message: error.message },
			signedInEmail: event.locals.user?.email ?? null,
			alreadyInOrganization: Boolean(event.locals.membership)
		};
	}
};
