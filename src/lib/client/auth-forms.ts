import { passwordProblem } from '../password-rules';

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | undefined {
	const value = email.trim();
	if (!value) return 'Enter your email address.';
	if (/\s/.test(value)) return 'Email addresses can’t contain spaces.';
	if (!EMAIL_PATTERN.test(value)) return 'Enter an email address like name@example.com.';
	if (value.length > 254) return 'That email address is too long.';
}

export function validatePassword(password: string, mode: 'login' | 'signup'): string | undefined {
	if (!password) return mode === 'login' ? 'Enter your password.' : 'Create a password.';
	if (mode === 'signup') return passwordProblem(password) ?? undefined;
}

export function validateName(name: string, label = 'your name'): string | undefined {
	if (!name.trim()) return `Enter ${label}.`;
	if (name.trim().length > 100) return 'Keep it to 100 characters or fewer.';
}

export function validateOrganizationName(name: string): string | undefined {
	if (!name.trim()) return 'Enter your business name.';
	if (name.trim().length < 2) return 'Use at least 2 characters.';
	if (name.trim().length > 100) return 'Keep the name to 100 characters or fewer.';
}

/** The error object better-auth's client returns (`{ status, code?, message? }`). */
export type AuthClientError = { code?: string; message?: string; status?: number } | null | undefined;

/** Which form field a server error belongs to, so it can be shown next to that field. */
export function authErrorField(error: AuthClientError): 'email' | 'password' | null {
	switch (error?.code) {
		case 'INVALID_EMAIL':
			return 'email';
		case 'PASSWORD_TOO_SHORT':
		case 'PASSWORD_TOO_LONG':
		case 'PASSWORD_TOO_WEAK':
			return 'password';
		default:
			return null;
	}
}

/** Turns better-auth errors into messages people can act on. */
export function authErrorMessage(error: AuthClientError, fallback: string): string {
	switch (error?.code) {
		case 'INVALID_EMAIL_OR_PASSWORD':
			return 'That email and password don’t match an account.';
		case 'USER_ALREADY_EXISTS':
		case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
			return 'An account already uses this email.';
		case 'PASSWORD_TOO_SHORT':
			return 'Use at least 8 characters.';
		case 'PASSWORD_TOO_LONG':
			return 'Use 128 characters or fewer.';
		case 'PASSWORD_TOO_WEAK':
			return error.message || 'Your password doesn’t meet all the rules yet.';
		case 'INVALID_EMAIL':
			return 'Enter an email address like name@example.com.';
		case 'TOO_MANY_REQUESTS':
			return 'Too many attempts. Wait a minute and try again.';
		case 'INVALID_PASSWORD':
			return 'That password isn’t right.';
		case 'SESSION_EXPIRED':
			return 'For your security, log out and back in, then try again.';
		case 'INVALID_TOKEN':
			return 'This reset link is invalid or has expired. Ask for a new one.';
		case 'CREDENTIAL_ACCOUNT_NOT_FOUND':
			return 'This account signs in with Google, so it has no password.';
		case 'INVALID_IMAGE':
		case 'INVALID_NAME':
		case 'OWNER_HAS_TEAM':
			return error.message || fallback;
		case 'EMAIL_NOT_DELIVERABLE':
			return error.message || 'We couldn’t send the email. Please try again later.';
		case 'FAILED_TO_CREATE_USER':
		case 'FAILED_TO_CREATE_SESSION':
			return 'We couldn’t finish that. Please try again.';
	}
	if (error?.status === 429) return 'Too many attempts. Wait a minute and try again.';
	if (error?.status && error.status >= 500) return 'Something went wrong on our side. Try again in a moment.';
	return fallback;
}

/** Message for a request that never reached the server. */
export function networkErrorMessage(): string {
	if (typeof navigator !== 'undefined' && navigator.onLine === false) {
		return 'You’re offline. Check your connection and try again.';
	}
	return 'We couldn’t reach LineFlow. Check your connection and try again.';
}

/** Reads `{ error: { message } }` from one of our API responses. */
export async function apiErrorMessage(response: Response, fallback: string): Promise<string> {
	if (response.status === 429) return 'Too many attempts. Wait a minute and try again.';
	try {
		const body = (await response.json()) as { error?: { message?: string } };
		if (body.error?.message && response.status < 500) return body.error.message;
	} catch {
		// Not JSON: fall through.
	}
	return response.status >= 500 ? 'Something went wrong on our side. Try again in a moment.' : fallback;
}

/** Builds an auth page link that keeps `redirectTo` (and optionally a prefilled email). */
export function authLink(path: '/login' | '/signup' | '/forgot-password', redirectTo: string | null, email?: string | null): string {
	const params = new URLSearchParams();
	if (redirectTo) params.set('redirectTo', redirectTo);
	if (email) params.set('email', email);
	const query = params.toString();
	return query ? `${path}?${query}` : path;
}

export function focusFirstError(errors: Record<string, string | undefined>, ids: Record<string, string>): void {
	const first = Object.keys(ids).find((key) => errors[key]);
	if (first) document.getElementById(ids[first])?.focus();
}
