import { APIError } from 'better-auth/api';
import { imageProblem } from '../../images';

/** Validates `/update-user`: name length and the profile image (small PNG/JPEG/WebP data URL). */
export function assertValidProfileUpdate(path: string, body: unknown): void {
	if (path !== '/update-user' || !body || typeof body !== 'object') return;
	const { name, image } = body as { name?: unknown; image?: unknown };
	if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) {
		throw new APIError('BAD_REQUEST', { code: 'INVALID_NAME', message: 'Enter a name of up to 100 characters.' });
	}
	if (image !== undefined && image !== null) {
		const problem = typeof image === 'string' ? imageProblem(image) : 'Use a PNG, JPEG or WebP image.';
		if (problem) throw new APIError('BAD_REQUEST', { code: 'INVALID_IMAGE', message: problem });
	}
}
