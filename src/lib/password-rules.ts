/**
 * Password rules shared by the sign-up forms (live checklist) and the server (enforcement).
 * Only new passwords are checked; existing passwords still log in.
 */
export interface PasswordRule {
	id: 'length' | 'uppercase' | 'lowercase' | 'symbol';
	label: string;
	test: (password: string) => boolean;
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_RULES: readonly PasswordRule[] = [
	{ id: 'length', label: `At least ${PASSWORD_MIN_LENGTH} characters`, test: (p) => p.length >= PASSWORD_MIN_LENGTH },
	{ id: 'uppercase', label: 'One uppercase letter', test: (p) => /\p{Lu}/u.test(p) },
	{ id: 'lowercase', label: 'One lowercase letter', test: (p) => /\p{Ll}/u.test(p) },
	{ id: 'symbol', label: 'One symbol (like ! @ # $)', test: (p) => /[^\p{L}\p{N}\s]/u.test(p) }
];

export function passwordRuleResults(password: string) {
	return PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(password) }));
}

/** Null when the password meets every rule, otherwise a short message. */
export function passwordProblem(password: string): string | null {
	if (password.length > PASSWORD_MAX_LENGTH) return `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`;
	if (password.trim() !== password) return 'Remove spaces at the start or end.';
	const missing = PASSWORD_RULES.filter((rule) => !rule.test(password));
	if (missing.length === 0) return null;
	return missing.length === 1 ? `Add ${missing[0].label.toLowerCase()}.` : 'Your password doesn’t meet all the rules yet.';
}
