import { APIError, createAuthMiddleware } from 'better-auth/api';
import { passwordProblem } from '../../password-rules';
import { assertValidProfileUpdate } from './profile-policy';

/** Routes that set a new password, and the body field that holds it. */
const PASSWORD_FIELDS: Record<string, 'password' | 'newPassword'> = {
	'/sign-up/email': 'password',
	'/change-password': 'newPassword',
	'/reset-password': 'newPassword'
};

/** Throws when a new password breaks the shared rules; returns nothing otherwise. */
export function assertStrongPassword(path: string, body: unknown): void {
	const field = PASSWORD_FIELDS[path];
	if (!field || !body || typeof body !== 'object') return;
	const password = (body as Record<string, unknown>)[field];
	if (typeof password !== 'string') return;
	const problem = passwordProblem(password);
	if (problem) throw new APIError('BAD_REQUEST', { code: 'PASSWORD_TOO_WEAK', message: problem });
}

/**
 * better-auth `hooks.before`: server-side checks the forms can't be trusted with —
 * password rules on new passwords, and name/image limits on profile updates.
 */
export const passwordPolicyHook = createAuthMiddleware(async (ctx) => {
	assertStrongPassword(ctx.path, ctx.body);
	assertValidProfileUpdate(ctx.path, ctx.body);
});
