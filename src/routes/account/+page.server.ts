import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';

/** Settings: profile, password, business link (admins), connected accounts and account deletion. */
export const load = (async ({ locals, request }) => {
	if (!locals.user) redirect(303, resolve('/login'));
	const user = locals.user;

	const [{ getAuth }, { deps }] = await Promise.all([import('../../lib/server/auth'), import('../../lib/server/queue-repository')]);
	const auth = await getAuth();
	const accounts = await auth.api.listUserAccounts({ headers: request.headers }).catch(() => []);
	const providers = accounts.map((account) => account.providerId);

	let business: { name: string; logo: string | null; brandColor: string | null; isOwner: boolean; role: 'admin' | 'host' } | null = null;
	if (locals.membership) {
		const organization = await deps.organizations.getOrganization(locals.membership.organizationId);
		if (organization) {
			business = {
				name: organization.name,
				logo: organization.logo ?? null,
				brandColor: organization.brandColor ?? null,
				isOwner: organization.ownerId === user.id,
				role: locals.membership.role
			};
		}
	}

	return {
		profile: { name: user.name, email: user.email, image: user.image ?? null, emailVerified: user.emailVerified },
		hasPassword: providers.includes('credential'),
		hasGoogle: providers.includes('google'),
		business
	};
}) satisfies PageServerLoad;
