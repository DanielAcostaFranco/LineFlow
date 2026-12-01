import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Signed-in users skip the landing page and go to their dashboard (by role, via /home). */
export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/home');
	return {};
};
