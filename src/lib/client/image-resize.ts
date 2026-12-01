/** Crops an uploaded image to a centered square and resizes it, returning a WebP (or PNG) data URL. */
export async function squareImageDataUrl(file: File, size = 256): Promise<string> {
	if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
	if (file.size > 15 * 1024 * 1024) throw new Error('That file is too large. Pick one under 15 MB.');
	const bitmap = await createImageBitmap(file).catch(() => {
		throw new Error('We couldn’t read that image. Try another one.');
	});
	const side = Math.min(bitmap.width, bitmap.height);
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('We couldn’t process that image.');
	context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
	bitmap.close();
	const webp = canvas.toDataURL('image/webp', 0.85);
	return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
}
