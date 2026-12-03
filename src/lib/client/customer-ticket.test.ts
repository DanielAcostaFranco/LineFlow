import { describe, expect, it } from 'vitest';
import { estimatedWaitMinutes } from './customer-ticket';

describe('estimatedWaitMinutes', () => {
	it('is zero when you are next', () => {
		expect(estimatedWaitMinutes(1, 5, 1)).toBe(0);
		expect(estimatedWaitMinutes(null, 5, 1)).toBe(0);
	});

	it('multiplies people ahead by minutes each, shared across slots', () => {
		expect(estimatedWaitMinutes(4, 5, 1)).toBe(15);
		expect(estimatedWaitMinutes(4, 5, 3)).toBe(5);
	});

	it('never shows less than a minute while someone is ahead', () => {
		expect(estimatedWaitMinutes(2, 0, 1)).toBe(1);
	});
});
