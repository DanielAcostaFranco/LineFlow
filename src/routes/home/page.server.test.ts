import { describe, expect, it } from 'vitest';
import { load } from './+page.server';

function redirectOf(user: { role: string } | null, query = '') {
	try {
		load({ locals: { user }, url: new URL(`https://lineflow.test/home${query}`) } as unknown as Parameters<typeof load>[0]);
	} catch (thrown) {
		return (thrown as { location: string }).location;
	}
	throw new Error('expected a redirect');
}

describe('/home redirect', () => {
	it('sends each role to its dashboard', () => {
		expect(redirectOf({ role: 'admin' })).toBe('/admin');
		expect(redirectOf({ role: 'host' })).toBe('/host/dashboard');
		expect(redirectOf({ role: 'customer' })).toBe('/join');
		expect(redirectOf(null)).toBe('/login');
	});

	it('keeps the verified flag from the email link', () => {
		expect(redirectOf({ role: 'customer' }, '?verified=1')).toBe('/join?verified=1');
		expect(redirectOf({ role: 'customer' }, '?verified=1&redirectTo=%2Finvite%2Fabc%3Fx%3D1')).toBe('/invite/abc?x=1&verified=1');
	});

	it('ignores unsafe redirect targets', () => {
		expect(redirectOf({ role: 'customer' }, '?redirectTo=%2F%2Fevil.com')).toBe('/join');
	});
});
