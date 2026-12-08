import { getRequestEvent } from '$app/server';
import * as env from '$app/env/private';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { userAdditionalFields } from './schemas/user';
import { passwordPolicyHook } from './auth/password-policy';

function requiredEnvironmentValue(name: 'BETTER_AUTH_SECRET' | 'BETTER_AUTH_URL'): string {
	const value = env[name]?.trim();

	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}

	if (name === 'BETTER_AUTH_SECRET' && value.length < 32) {
		throw new Error('BETTER_AUTH_SECRET must be at least 32 characters long');
	}

	return value;
}

function googleProvider() {
	const clientId = env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();

	if (!clientId && !clientSecret) return undefined;
	if (!clientId || !clientSecret) {
		throw new Error('Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured');
	}

	return { clientId, clientSecret };
}

export function isGoogleAuthEnabled() {
	return googleProvider() !== undefined;
}

async function initializeAuth() {
	const secret = requiredEnvironmentValue('BETTER_AUTH_SECRET');
	const baseURL = requiredEnvironmentValue('BETTER_AUTH_URL');
	const google = googleProvider();
	const { db, ensureQueueIndexes } = await import('./db');

	await ensureQueueIndexes(db);

	return betterAuth({
		database: mongodbAdapter(db),
		baseURL,
		secret,
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 8,
			maxPasswordLength: 128,
			// "Forgot password?": POST /api/auth/request-password-reset emails a one-time link.
			// Better Auth answers the same whether or not the account exists.
			resetPasswordTokenExpiresIn: 60 * 60,
			revokeSessionsOnPasswordReset: true,
			sendResetPassword: async ({ user, url }) => {
				const { sendPasswordResetEmail } = await import('./email');
				await sendPasswordResetEmail(user, url);
			}
		},
		// Every email/password sign-up gets a link (Google accounts are already verified).
		// Resend: POST /api/auth/send-verification-email. Delivery failures never block sign-up.
		emailVerification: {
			sendOnSignUp: true,
			autoSignInAfterVerification: true,
			expiresIn: 60 * 60 * 24,
			sendVerificationEmail: async ({ user, url }) => {
				const { EmailDeliveryError, sendEmail, verificationEmail } = await import('./email');
				try {
					await sendEmail(verificationEmail(user, url));
				} catch (error) {
					if (!(error instanceof EmailDeliveryError)) throw error;
					console.error(error.message);
					const { dev } = await import('$app/env');
					// Shown to the user (code EMAIL_NOT_DELIVERABLE) instead of a generic server error.
					throw new APIError('SERVICE_UNAVAILABLE', {
						code: 'EMAIL_NOT_DELIVERABLE',
						message: error.recipientNotAllowed
							? `We can’t email this address yet.${dev ? ' (Development: the link is in the server terminal.)' : ''}`
							: 'We couldn’t send the email. Please try again later.'
					});
				}
			}
		},
		socialProviders: google ? { google } : {},
		account: {
			accountLinking: { disableImplicitLinking: true }
		},
		onAPIError: {
			errorURL: new URL('/login', baseURL).toString()
		},
		user: {
			additionalFields: userAdditionalFields,
			deleteUser: {
				enabled: true,
				// Releases tickets, leaves the organization and hands over ownership (or refuses).
				beforeDelete: async (user) => {
					const [{ prepareAccountDeletion }, { deps }, { QueueError }] = await Promise.all([
						import('./organization-domain'),
						import('./queue-repository'),
						import('./queue-domain')
					]);
					try {
						await prepareAccountDeletion(deps, user.id);
					} catch (error) {
						if (error instanceof QueueError) throw new APIError('BAD_REQUEST', { code: error.code, message: error.message });
						throw error;
					}
				}
			}
		},
		hooks: {
			before: passwordPolicyHook
		},
		advanced: {
			useSecureCookies: true,
			defaultCookieAttributes: {
				httpOnly: true,
				secure: true,
				sameSite: 'lax'
			}
		},
		plugins: [sveltekitCookies(getRequestEvent)]
	});
}

let authPromise: ReturnType<typeof initializeAuth> | undefined;

export function getAuth() {
	authPromise ??= initializeAuth().catch((error) => {
		authPromise = undefined;
		throw error;
	});
	return authPromise;
}
