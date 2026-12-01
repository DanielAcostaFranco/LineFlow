import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Staff already in an organization go straight to their dashboard. */
export const load: PageServerLoad = ({ locals }) => {
	if (locals.membership) redirect(303, '/home');
	return {};
};
