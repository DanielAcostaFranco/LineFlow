import { actorFrom } from '../../../lib/server/api';
import { organizationRatings } from '../../../lib/server/queue-domain';
import { deps } from '../../../lib/server/queue-repository';
import type { PageServerLoad } from './$types';

/** Ratings: each queue's ratings, last 7 days and all time. */
export const load: PageServerLoad = async (event) => ({ ratings: await organizationRatings(deps, actorFrom(event)) });
