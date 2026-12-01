import { describe, expect, it } from 'vitest';
import { createFieldValidation } from './field-validation.svelte';

function setup() {
	const values = { email: '' };
	const form = createFieldValidation({
		email: () => ({ value: values.email, error: values.email.includes('@') ? undefined : 'Bad email' })
	});
	return { values, form };
}

describe('createFieldValidation', () => {
	it('does not flag an empty field on blur before submit', () => {
		const { form } = setup();
		form.blur('email');
		expect(form.errors.email).toBeUndefined();
	});

	it('flags a filled, invalid field on blur and clears it once fixed while typing', () => {
		const { values, form } = setup();
		values.email = 'nope';
		form.blur('email');
		expect(form.errors.email).toBe('Bad email');
		values.email = 'a@b.co';
		form.input('email');
		expect(form.errors.email).toBeUndefined();
	});

	it('does not re-validate on input when no error is showing', () => {
		const { values, form } = setup();
		values.email = 'still typing';
		form.input('email');
		expect(form.errors.email).toBeUndefined();
	});

	it('validates everything on submit, including empty fields afterwards', () => {
		const { form } = setup();
		expect(form.validateAll()).toBe(false);
		expect(form.errors.email).toBe('Bad email');
		form.blur('email');
		expect(form.errors.email).toBe('Bad email');
	});

	it('can show a server error on a field', () => {
		const { form } = setup();
		form.set('email', 'Taken');
		expect(form.errors.email).toBe('Taken');
	});
});
