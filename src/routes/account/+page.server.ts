import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { actorFrom } from '../../lib/server/api';
import type { PageServerLoad } from './$types';

/** Settings: profile, invitations, password, business link (admins), connected accounts and account deletion. */
export const load = (async (event) => {
	const { locals, request } = event;
	if (!locals.user) redirect(303, resolve('/login'));
	const user = locals.user;

	const [{ getAuth }, { deps }, { listMyInvitations }] = await Promise.all([
		import('../../lib/server/auth'), import('../../lib/server/queue-repository'), import('../../lib/server/organization-domain')
	]);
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

	const invitations = await listMyInvitations(deps, actorFrom(event));

	return {
		profile: { name: user.name, email: user.email, image: user.image ?? null, emailVerified: user.emailVerified },
		hasPassword: providers.includes('credential'),
		hasGoogle: providers.includes('google'),
		business,
		invitations
	};
}) satisfies PageServerLoad;
