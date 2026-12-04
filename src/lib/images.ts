/**
 * Profile photos (256×256) and business logos (up to 512×256, keeping their shape) are stored
 * as small data URLs resized in the browser, so no separate file storage is needed. These limits are enforced on the server.
 */
export const IMAGE_MAX_BYTES = 150 * 1024;
const DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Null when the value is an acceptable image, otherwise a short message. */
export function imageProblem(value: string): string | null {
	const match = DATA_URL.exec(value);
	if (!match) return 'Use a PNG, JPEG or WebP image.';
	const bytes = Math.floor((match[2].length * 3) / 4);
	if (bytes > IMAGE_MAX_BYTES) return 'That image is too large. Try a smaller one.';
	return null;
}
