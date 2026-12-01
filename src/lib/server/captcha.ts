import { dev } from '$app/env';
import * as env from '$app/env/private';
import { QueueError } from './queue-domain';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface CaptchaOptions {
	secret?: string;
	/** When no secret is configured: true skips the check (development), false fails closed. */
	allowWithoutSecret: boolean;
	remoteIp?: string;
	fetchImpl?: typeof fetch;
}

/** Verifies a Cloudflare Turnstile token on the server. Throws a QueueError when it fails. */
export async function verifyTurnstile(token: unknown, options: CaptchaOptions): Promise<void> {
	if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
		throw new QueueError(400, 'CAPTCHA_REQUIRED', 'Complete the captcha to continue.');
	}
	const secret = options.secret?.trim();
	if (!secret) {
		if (options.allowWithoutSecret) return;
		throw new QueueError(503, 'CAPTCHA_UNAVAILABLE', 'The captcha isn’t set up yet. Please try again later.');
	}

	const form = new URLSearchParams({ secret, response: token });
	if (options.remoteIp) form.set('remoteip', options.remoteIp);
	let success = false;
	try {
		const response = await (options.fetchImpl ?? fetch)(SITEVERIFY_URL, { method: 'POST', body: form });
		success = ((await response.json()) as { success?: boolean }).success === true;
	} catch {
		throw new QueueError(503, 'CAPTCHA_UNAVAILABLE', 'We couldn’t check the captcha. Please try again.');
	}
	if (!success) throw new QueueError(400, 'CAPTCHA_FAILED', 'The captcha check failed. Please try again.');
}

export function verifyCaptcha(token: unknown, remoteIp?: string): Promise<void> {
	return verifyTurnstile(token, { secret: env.TURNSTILE_SECRET_KEY, allowWithoutSecret: dev, remoteIp });
}

/** Site key for the browser widget; null means the captcha is skipped (development only). */
export function captchaSiteKey(): string | null {
	return env.TURNSTILE_SITE_KEY?.trim() || null;
}
