import QRCode from 'qrcode';

/** An SVG QR code for `text`, in LineFlow's ink color on white. */
export function qrSvg(text: string): Promise<string> {
	return QRCode.toString(text, {
		type: 'svg',
		margin: 1,
		errorCorrectionLevel: 'M',
		color: { dark: '#243e32', light: '#ffffff' }
	});
}
