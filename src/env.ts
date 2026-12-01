import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	MONGODB_URI: { schema: (value) => value },
	MONGODB_DB: { schema: (value) => value },
	BETTER_AUTH_SECRET: { schema: (value) => value },
	BETTER_AUTH_URL: { schema: (value) => value },
	GOOGLE_CLIENT_ID: { schema: (value) => value },
	GOOGLE_CLIENT_SECRET: { schema: (value) => value },
	SMTP_HOST: { schema: (value) => value },
	SMTP_PORT: { schema: (value) => value },
	SMTP_USER: { schema: (value) => value },
	SMTP_PASS: { schema: (value) => value },
	SMTP_FROM: { schema: (value) => value },
	RESEND_API_KEY: { schema: (value) => value },
	EMAIL_FROM: { schema: (value) => value },
	TURNSTILE_SITE_KEY: { schema: (value) => value },
	TURNSTILE_SECRET_KEY: { schema: (value) => value }
});
