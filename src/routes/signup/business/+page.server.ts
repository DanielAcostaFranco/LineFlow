import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * Business registration. Signed-out visitors create an account and an organization in one go;
 * signed-in users without an organization only fill in the organization. Staff already in an
 * organization are sent home (one organization per person).
 */
export const load: PageServerLoad = ({ locals }) => {
	if (locals.membership) redirect(303, '/home');
	return { account: locals.user ? { name: locals.user.name, email: locals.user.email } : null };
};
