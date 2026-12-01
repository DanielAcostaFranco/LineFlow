import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	getAuth: vi.fn(),
	getMembership: vi.fn()
}));

vi.mock('$app/env', () => ({ building: false }));
vi.mock('./lib/server/auth', () => ({ getAuth: mocks.getAuth }));
vi.mock('./lib/server/membership', () => ({ getMembership: mocks.getMembership }));

import { handle } from './hooks.server';

beforeEach(() => {
	mocks.getAuth.mockReset();
	mocks.getMembership.mockReset();
	mocks.getMembership.mockResolvedValue(null);
});

describe('server session hook', () => {
	it('uses the active membership as the effective role', async () => {
		const user = { id: 'user-id', role: 'customer' };
		const getSession = vi.fn(async () => ({ user, session: { id: 's' } }));
		const event = { request: new Request('https://lineflow.example'), locals: {} } as Parameters<typeof handle>[0]['event'];

		mocks.getAuth.mockResolvedValue({ api: { getSession } });
		mocks.getMembership.mockResolvedValue({ organizationId: 'org-1', role: 'host' });

		await handle({ event, resolve: vi.fn(async () => new Response('ok')) });

		expect(mocks.getMembership).toHaveBeenCalledWith('user-id');
		expect(event.locals.user).toMatchObject({ id: 'user-id', role: 'host' });
		expect(event.locals.membership).toEqual({ organizationId: 'org-1', role: 'host' });
	});

	it('populates locals from the request session', async () => {
		const user = { id: 'user-id' };
		const session = { id: 'session-id', userId: user.id };
		const getSession = vi.fn(async () => ({ user, session }));
		const response = new Response('ok');
		const resolve = vi.fn(async () => response);
		const event = {
			request: new Request('https://lineflow.example'),
			locals: {}
		} as Parameters<typeof handle>[0]['event'];

		mocks.getAuth.mockResolvedValue({ api: { getSession } });

		await expect(handle({ event, resolve })).resolves.toBe(response);

		expect(getSession).toHaveBeenCalledWith({ headers: event.request.headers });
		expect(event.locals.user).toEqual({ ...user, role: 'customer' });
		expect(event.locals.membership).toBeNull();
		expect(event.locals.session).toBe(session);
	});

	it('sets both locals to null when no session exists', async () => {
		const getSession = vi.fn(async () => null);
		const resolve = vi.fn(async () => new Response('ok'));
		const event = {
			request: new Request('https://lineflow.example'),
			locals: {}
		} as Parameters<typeof handle>[0]['event'];

		mocks.getAuth.mockResolvedValue({ api: { getSession } });

		await handle({ event, resolve });

		expect(event.locals.user).toBeNull();
		expect(event.locals.session).toBeNull();
	});
});
