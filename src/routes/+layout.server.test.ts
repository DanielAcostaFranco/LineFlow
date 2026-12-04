import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/server/auth', () => ({ isGoogleAuthEnabled: () => true }));
vi.mock('../lib/server/captcha', () => ({ captchaSiteKey: () => null }));
vi.mock('../lib/server/queue-repository', () => ({
	deps: { organizations: { getOrganization: async (id: string) => (id === 'org-1' ? { brandColor: '#1a4fa0' } : null) } }
}));

import { load } from './+layout.server';

describe('layout authentication data', () => {
	it('exposes only the user profile needed by the UI and Google availability', async () => {
		const user = {
			id: 'user-id',
			name: 'Taylor',
			email: 'taylor@example.com',
			role: 'customer',
			emailVerified: false
		};

		expect(await load({ locals: { user } } as Parameters<typeof load>[0])).toEqual({
			staffBrandColor: null,
			user: { email: 'taylor@example.com', name: 'Taylor', image: null, role: 'customer', emailVerified: false },
			googleAuthEnabled: true,
			turnstileSiteKey: null
		});
	});

	it('exposes no user for an anonymous visitor', async () => {
		expect(await load({ locals: { user: null } } as Parameters<typeof load>[0])).toEqual({
			staffBrandColor: null,
			user: null,
			googleAuthEnabled: true,
			turnstileSiteKey: null
		});
	});

	it('gives staff their business’s brand color', async () => {
		const user = { id: 'u', name: 'Ana', email: 'ana@example.com', role: 'admin', emailVerified: true };
		const data = await load({ locals: { user, membership: { organizationId: 'org-1', role: 'admin' } } } as Parameters<typeof load>[0]);
		expect(data.staffBrandColor).toBe('#1a4fa0');
	});
});
