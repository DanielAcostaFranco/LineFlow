import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Tickets now live on each queue's page (/join/:queueId); /ticket just points to /join. */
export const load: PageServerLoad = () => redirect(307, '/join');
