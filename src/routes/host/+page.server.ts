import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';

/** /host is just the entry point to the host dashboard. */
export const load: PageServerLoad = () => redirect(303, resolve('/host/dashboard'));
export const load = () => redirect(303, resolve('/host/dashboard'));
