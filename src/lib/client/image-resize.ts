async function readImage(file: File) {
	if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
	if (file.size > 15 * 1024 * 1024) throw new Error('That file is too large. Pick one under 15 MB.');
	return createImageBitmap(file).catch(() => {
		throw new Error('We couldn’t read that image. Try another one.');
	});
}

function toDataUrl(canvas: HTMLCanvasElement) {
	const webp = canvas.toDataURL('image/webp', 0.85);
	return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
}

/** The size that fits inside maxWidth × maxHeight keeping the shape, never enlarging. */
export function fitSize(width: number, height: number, maxWidth: number, maxHeight: number) {
	const scale = Math.min(1, maxWidth / width, maxHeight / height);
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Resizes a logo keeping its shape (square, wide or tall) and transparency,
 * returning a WebP (or PNG) data URL.
 */
export async function fittedImageDataUrl(file: File, maxWidth = 512, maxHeight = 256): Promise<string> {
	const bitmap = await readImage(file);
	const { width, height } = fitSize(bitmap.width, bitmap.height, maxWidth, maxHeight);
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('We couldn’t process that image.');
	context.imageSmoothingQuality = 'high';
	context.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();
	return toDataUrl(canvas);
}

/** Crops an uploaded image to a centered square and resizes it, returning a WebP (or PNG) data URL. */
export async function squareImageDataUrl(file: File, size = 256): Promise<string> {
	const bitmap = await readImage(file);
	const side = Math.min(bitmap.width, bitmap.height);
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('We couldn’t process that image.');
	context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
	bitmap.close();
	return toDataUrl(canvas);
}
