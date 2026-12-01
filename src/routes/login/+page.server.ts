import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Already signed in: skip the form and go to the user's home (keeping any redirectTo). */
export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, `/home${url.search}`);
	return {};
};
