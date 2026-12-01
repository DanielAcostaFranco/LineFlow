/**
 * Per-field validation for forms:
 * - a field is checked when you leave it (if you typed something),
 * - once a field shows an error, it re-checks as you type so the error clears as soon as it's fixed,
 * - `validateAll()` checks everything on submit.
 */
export function createFieldValidation<K extends string>(fields: Record<K, () => { value: string; error: string | undefined }>) {
	const errors = $state<Partial<Record<K, string>>>({});
	let submitted = false;

	const check = (key: K) => {
		errors[key] = fields[key]().error;
	};

	return {
		get errors() {
			return errors;
		},
		/** Call on blur. Empty fields aren't flagged until the form is submitted. */
		blur(key: K) {
			if (submitted || fields[key]().value.trim()) check(key);
		},
		/** Call on input. Only re-checks a field that's already showing an error. */
		input(key: K) {
			if (errors[key]) check(key);
		},
		/** Puts a server-side error next to a field. */
		set(key: K, message: string) {
			errors[key] = message;
		},
		/** Checks every field; returns true when the form is valid. */
		validateAll(): boolean {
			submitted = true;
			for (const key of Object.keys(fields) as K[]) check(key);
			return !Object.values(errors).some(Boolean);
		}
	};
}
