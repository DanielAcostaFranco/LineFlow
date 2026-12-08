import { describe, expect, it } from 'vitest';
import {
	apiErrorMessage, authErrorField, authErrorMessage, authLink, validateEmail, validateOrganizationName, validatePassword
} from './auth-forms';

describe('auth form validation', () => {
	it('validates email', () => {
		expect(validateEmail('')).toBe('Enter your email address.');
		expect(validateEmail('nope')).toMatch(/name@example.com/);
		expect(validateEmail(' a@b.co ')).toBeUndefined();
	});

	it('only enforces the password rules on signup', () => {
		expect(validatePassword('short', 'login')).toBeUndefined();
		expect(validatePassword('short', 'signup')).toBe('Your password doesn’t meet all the rules yet.');
		expect(validatePassword('Longenough', 'signup')).toBe('Add one symbol (like ! @ # $).');
		expect(validatePassword('Longenough!', 'signup')).toBeUndefined();
		expect(validatePassword('', 'login')).toBe('Enter your password.');
	});

	it('validates organization names', () => {
		expect(validateOrganizationName(' a ')).toBeDefined();
		expect(validateOrganizationName('Student Services')).toBeUndefined();
	});
});

describe('authErrorMessage', () => {
	it('maps known better-auth codes', () => {
		expect(authErrorMessage({ code: 'INVALID_EMAIL_OR_PASSWORD' }, 'x')).toMatch(/don’t match/);
		expect(authErrorMessage({ code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }, 'x')).toBe('An account already uses this email.');
	});

	it('falls back for unknown errors', () => {
		expect(authErrorMessage({ code: 'SOMETHING' }, 'Try again.')).toBe('Try again.');
		expect(authErrorMessage(null, 'Try again.')).toBe('Try again.');
	});
});

describe('authLink', () => {
	it('keeps redirectTo and email', () => {
		expect(authLink('/login', null)).toBe('/login');
		expect(authLink('/forgot-password', null, 'a@b.co')).toBe('/forgot-password?email=a%40b.co');
		expect(authErrorMessage({ code: 'INVALID_TOKEN' }, 'x')).toMatch(/invalid or has expired/);
		expect(authLink('/signup', '/invite/abc', 'a@b.co')).toBe('/signup?redirectTo=%2Finvite%2Fabc&email=a%40b.co');
	});
});

describe('more validation cases', () => {
	it('rejects spaces inside an email and over-long emails', () => {
		expect(validateEmail('a b@c.co')).toBe('Email addresses can’t contain spaces.');
		expect(validateEmail(`${'a'.repeat(250)}@b.co`)).toBe('That email address is too long.');
	});

	it('flags leading or trailing spaces in a new password only', () => {
		expect(validatePassword(' Password1!', 'signup')).toBe('Remove spaces at the start or end.');
		expect(validatePassword(' password1', 'login')).toBeUndefined();
	});
});

describe('server and network errors', () => {
	it('handles rate limiting by code or status', () => {
		expect(authErrorMessage({ code: 'TOO_MANY_REQUESTS' }, 'x')).toMatch(/Too many attempts/);
		expect(authErrorMessage({ status: 429 }, 'x')).toMatch(/Too many attempts/);
	});

	it('uses a server-side message for 5xx errors', () => {
		expect(authErrorMessage({ status: 503 }, 'x')).toMatch(/on our side/);
	});

	it('routes field-specific errors to their field', () => {
		expect(authErrorField({ code: 'INVALID_EMAIL' })).toBe('email');
		expect(authErrorField({ code: 'PASSWORD_TOO_SHORT' })).toBe('password');
		expect(authErrorField({ code: 'INVALID_EMAIL_OR_PASSWORD' })).toBeNull();
	});

	it('reads API errors safely', async () => {
		const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
		expect(await apiErrorMessage(json(409, { error: { message: 'Already in an org.' } }), 'fallback')).toBe('Already in an org.');
		expect(await apiErrorMessage(json(500, { error: { message: 'stack trace' } }), 'fallback')).toMatch(/on our side/);
		expect(await apiErrorMessage(new Response('<html>', { status: 400 }), 'fallback')).toBe('fallback');
		expect(await apiErrorMessage(json(429, {}), 'fallback')).toMatch(/Too many attempts/);
	});
});
