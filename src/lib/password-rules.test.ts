import { describe, expect, it } from 'vitest';
import { passwordProblem, passwordRuleResults } from './password-rules';

const met = (password: string) =>
	Object.fromEntries(passwordRuleResults(password).map((rule) => [rule.id, rule.met]));

describe('password rules', () => {
	it('reports each rule as it is met', () => {
		expect(met('')).toEqual({ length: false, uppercase: false, lowercase: false, symbol: false });
		expect(met('a')).toEqual({ length: false, uppercase: false, lowercase: true, symbol: false });
		expect(met('aB')).toMatchObject({ uppercase: true, lowercase: true });
		expect(met('aB!')).toMatchObject({ symbol: true, length: false });
		expect(met('abcdefB!')).toEqual({ length: true, uppercase: true, lowercase: true, symbol: true });
	});

	it('does not count digits or spaces as symbols, but counts accented letters as letters', () => {
		expect(met('Abcdefg1').symbol).toBe(false);
		expect(met('Abc defg').symbol).toBe(false);
		expect(met('ÁÉÍóúñ!x')).toMatchObject({ uppercase: true, lowercase: true, symbol: true });
	});

	it('explains what is missing', () => {
		expect(passwordProblem('Abcdefgh!')).toBeNull();
		expect(passwordProblem('abcdefgh!')).toBe('Add one uppercase letter.');
		expect(passwordProblem('abc')).toBe('Your password doesn’t meet all the rules yet.');
		expect(passwordProblem(' Abcdefgh!')).toBe('Remove spaces at the start or end.');
		expect(passwordProblem(`Aa!${'x'.repeat(130)}`)).toBe('Use 128 characters or fewer.');
	});
});
