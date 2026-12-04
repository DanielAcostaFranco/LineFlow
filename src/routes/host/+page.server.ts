import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
export const load = () => redirect(303, resolve('/host/dashboard'));
import type { PageServerLoad } from './$types';

/** /host is just the entry point to the host dashboard. */
export const load: PageServerLoad = () => redirect(307, '/host/dashboard');
