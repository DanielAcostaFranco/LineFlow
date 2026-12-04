import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
export const load = () => redirect(303, resolve('/host/dashboard'));
