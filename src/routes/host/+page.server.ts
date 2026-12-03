import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** /host is just the entry point to the host dashboard. */
export const load: PageServerLoad = () => redirect(307, '/host/dashboard');
