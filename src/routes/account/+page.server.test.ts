import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	listUserAccounts: vi.fn(async () => [{ providerId: 'credential' }]),
	getOrganization: vi.fn(async () => ({ name: 'Student Services', logo: null, ownerId: 'user-id' })),
	listMyInvitations: vi.fn(async () => [] as unknown[])
}));
vi.mock('../../lib/server/auth', () => ({ getAuth: async () => ({ api: { listUserAccounts: mocks.listUserAccounts } }) }));
vi.mock('../../lib/server/queue-repository', () => ({ deps: { organizations: { getOrganization: mocks.getOrganization } } }));
vi.mock('../../lib/server/organization-domain', () => ({ listMyInvitations: mocks.listMyInvitations }));

const { load } = await import('./+page.server');

const user = { id: 'user-id', name: 'Ana', email: 'ana@example.com', image: null, emailVerified: true };
const call = (locals: Record<string, unknown>) =>
	load({ locals, request: new Request('https://lineflow.test/account') } as unknown as Parameters<typeof load>[0]);

describe('account settings page', () => {
	it('redirects anonymous visitors to login', async () => {
		await expect(call({ user: null })).rejects.toMatchObject({ status: 303, location: '/login' });
	});

	it('loads the profile and whether the account has a password', async () => {
		expect(await call({ user, membership: null })).toEqual({
			profile: { name: 'Ana', email: 'ana@example.com', image: null, emailVerified: true },
			hasPassword: true,
			hasGoogle: false,
			business: null,
			invitations: []
		});
	});

	it('lists the pending invitations sent to the signed-in user', async () => {
		const invitation = { id: 'inv-1', organizationName: 'Tacos', role: 'host', invitedByName: 'Bo', expiresAt: '2030-01-01T00:00:00.000Z' };
		mocks.listMyInvitations.mockResolvedValueOnce([invitation]);
		const data = await call({ user, membership: null });
		expect(data.invitations).toEqual([invitation]);
		expect(mocks.listMyInvitations).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ id: 'user-id', email: 'ana@example.com', verifiedEmail: true }));
	});

	it('includes the business logo for admins', async () => {
		const data = await call({ user, membership: { organizationId: 'org-1', role: 'admin' } });
		expect(data.business).toEqual({ name: 'Student Services', logo: null, brandColor: null, isOwner: true, role: 'admin' });
	});
});
