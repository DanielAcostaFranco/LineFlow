import { describe, expect, it } from 'vitest';
import { qrSvg } from './qr';

describe('qrSvg', () => {
	it('returns an SVG in the brand ink color', async () => {
		const svg = await qrSvg('https://lineflow.example/join/abc');
		expect(svg.startsWith('<svg')).toBe(true);
		expect(svg).toContain('#243e32');
	});
});
