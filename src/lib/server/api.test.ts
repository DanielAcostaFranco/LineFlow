import { describe, expect, it } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { actorFrom } from './api';

describe('actorFrom', () => {
	it('maps the session email verification status to the queue actor', () => {
		const user = { id: 'user-id', name: 'Customer', role: 'customer', emailVerified: true };
		const event = { locals: { user } } as RequestEvent;

		expect(actorFrom(event)).toEqual({
			id: 'user-id',
			name: 'Customer',
			email: undefined,
			role: 'customer',
			verifiedEmail: true,
			organizationId: null
		});
	});

	it('takes the role and organization from the active membership, not the user document', () => {
		const user = { id: 'user-id', name: 'Admin', email: 'a@example.com', role: 'customer', emailVerified: true };
		const membership = { organizationId: 'org-1', role: 'admin' as const };
		const event = { locals: { user, membership } } as unknown as RequestEvent;

		expect(actorFrom(event)).toMatchObject({ role: 'admin', organizationId: 'org-1', email: 'a@example.com' });
	});

	it('treats a stale staff role without a membership as a customer', () => {
		const user = { id: 'user-id', name: 'Former host', role: 'host', emailVerified: true };
		const event = { locals: { user, membership: null } } as unknown as RequestEvent;

		expect(actorFrom(event)).toMatchObject({ role: 'customer', organizationId: null });
	});

	it('preserves an unverified email status', () => {
		const user = { id: 'user-id', name: 'Customer', role: 'customer', emailVerified: false };
		const event = { locals: { user } } as RequestEvent;

		expect(actorFrom(event).verifiedEmail).toBe(false);
	});
});
