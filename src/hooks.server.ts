import { building } from '$app/env';
import type { Handle } from '@sveltejs/kit/hooks';
import { getAuth } from './lib/server/auth';
import { getMembership } from './lib/server/membership';

export const handle: Handle = async ({ event, resolve }) => {
	if (!building) {
		const auth = await getAuth();
		const session = await auth.api.getSession({ headers: event.request.headers });
		const user = session?.user ?? null;
		const membership = user ? await getMembership(user.id) : null;

		// The active membership is the source of truth for staff roles; anyone without one is a customer.
		event.locals.user = user ? { ...user, role: membership?.role ?? 'customer' } : null;
		event.locals.session = session?.session ?? null;
		event.locals.membership = membership;
	}

	return resolve(event);
};
