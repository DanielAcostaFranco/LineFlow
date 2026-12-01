import { describe, expect, it } from 'vitest';
import { assertStrongPassword } from './password-policy';

describe('server password policy', () => {
	it('rejects weak passwords on sign-up, change and reset', () => {
		for (const [path, field] of [['/sign-up/email', 'password'], ['/change-password', 'newPassword'], ['/reset-password', 'newPassword']]) {
			expect(() => assertStrongPassword(path, { [field]: 'weakpassword' })).toThrow();
			expect(() => assertStrongPassword(path, { [field]: 'Strong-pass1' })).not.toThrow();
		}
	});

	it('uses a PASSWORD_TOO_WEAK code the forms understand', () => {
		try {
			assertStrongPassword('/sign-up/email', { password: 'nouppercase!' });
			expect.unreachable();
		} catch (error) {
			expect(error).toMatchObject({ body: { code: 'PASSWORD_TOO_WEAK', message: 'Add one uppercase letter.' } });
		}
	});

	it('leaves sign-in and other routes alone', () => {
		expect(() => assertStrongPassword('/sign-in/email', { password: 'weak' })).not.toThrow();
		expect(() => assertStrongPassword('/sign-up/email', undefined)).not.toThrow();
	});
});
