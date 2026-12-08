import { dev } from '$app/env';
import * as env from '$app/env/private';

export interface EmailMessage {
	to: string;
	subject: string;
	text: string;
	html: string;
}

export interface SmtpConfig {
	host: string;
	port: number;
	user: string;
	pass: string;
	/** Sender shown to recipients. Gmail requires the account's own address; defaults to `LineFlow <user>`. */
	from?: string;
}

export interface SmtpResult { accepted: unknown[]; rejected: unknown[]; response: string; messageId?: string }
export type SmtpSend = (config: SmtpConfig, mail: EmailMessage & { from: string }) => Promise<SmtpResult | void>;

export interface EmailTransportOptions {
	/** Used first when set (e.g. Gmail). */
	smtp?: SmtpConfig;
	/** Resend API key, used when there is no SMTP config. */
	apiKey?: string;
	/** Resend sender. */
	from?: string;
	allowConsole: boolean;
	fetchImpl?: typeof fetch;
	smtpSend?: SmtpSend;
	log?: (message: string) => void;
}

const DEFAULT_RESEND_FROM = 'LineFlow <onboarding@resend.dev>';

/**
 * The email service refused the email. `recipientNotAllowed` is Resend's test mode: without a
 * verified domain it only delivers to the Resend account owner's address.
 */
export class EmailDeliveryError extends Error {
	constructor(
		public readonly provider: 'smtp' | 'resend',
		public readonly status: number,
		public readonly detail: string,
		public readonly recipientNotAllowed: boolean
	) {
		super(`${provider === 'smtp' ? 'SMTP' : 'Resend'} rejected the email (${status}): ${detail}`);
	}
}

function printToConsole(message: EmailMessage, log: (message: string) => void, note = '') {
	log(`\n[LineFlow dev email]${note}\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
}

const transports = new Map<string, import('nodemailer').Transporter>();

/** Sends with nodemailer, reusing one connection pool per SMTP account. */
const nodemailerSend: SmtpSend = async (config, mail) => {
	const key = `${config.host}:${config.port}:${config.user}`;
	let transport = transports.get(key);
	if (!transport) {
		const nodemailer = await import('nodemailer');
		transport = nodemailer.createTransport({
			host: config.host,
			port: config.port,
			secure: config.port === 465,
			auth: { user: config.user, pass: config.pass }
		});
		transports.set(key, transport);
	}
	const info = await transport.sendMail(mail);
	return { accepted: info.accepted ?? [], rejected: info.rejected ?? [], response: info.response ?? '', messageId: info.messageId };
};

async function sendWithSmtp(message: EmailMessage, smtp: SmtpConfig, options: EmailTransportOptions, log: (message: string) => void) {
	const from = smtp.from?.trim() || `LineFlow <${smtp.user}>`;
	let result: SmtpResult | void;
	try {
		result = await (options.smtpSend ?? nodemailerSend)(smtp, { ...message, from });
	} catch (error) {
		const err = error as { responseCode?: number; code?: string; message?: string };
		const detail = err.code === 'EAUTH'
			? 'login refused. Check SMTP_USER and SMTP_PASS (for Gmail, use an app password).'
			: (err.message ?? 'unknown error');
		if (options.allowConsole) printToConsole(message, log, ' (SMTP failed, so here it is instead)');
		throw new EmailDeliveryError('smtp', err.responseCode ?? 0, detail, false);
	}
	if (result && result.rejected.length > 0) {
		throw new EmailDeliveryError('smtp', 0, `recipient rejected: ${result.response}`, false);
	}
	// Development: show what the mail server answered, to debug delivery.
	if (options.allowConsole && result) {
		log(`[LineFlow email] sent via SMTP to ${message.to} from ${from} → ${result.response}`);
	}
}

async function sendWithResend(message: EmailMessage, apiKey: string, options: EmailTransportOptions, log: (message: string) => void) {
	const response = await (options.fetchImpl ?? fetch)('https://api.resend.com/emails', {
		method: 'POST',
		headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({
			from: options.from?.trim() || DEFAULT_RESEND_FROM,
			to: [message.to],
			subject: message.subject,
			text: message.text,
			html: message.html
		})
	});
	if (!response.ok) {
		const detail = await response.text();
		const recipientNotAllowed = response.status === 403 && /only send testing emails|verify a domain/i.test(detail);
		if (options.allowConsole) printToConsole(message, log, ' (Resend refused it, so here it is instead)');
		throw new EmailDeliveryError('resend', response.status, detail, recipientNotAllowed);
	}
}

/**
 * Picks the email service: SMTP (e.g. Gmail) when configured, else Resend, else (development
 * only) the server terminal. Production with nothing configured refuses, so links are never
 * silently lost. When a service refuses in development, the email is also printed.
 */
export async function deliverEmail(message: EmailMessage, options: EmailTransportOptions): Promise<void> {
	const log = options.log ?? console.info;
	if (options.smtp) return sendWithSmtp(message, options.smtp, options, log);
	const apiKey = options.apiKey?.trim();
	if (apiKey) return sendWithResend(message, apiKey, options, log);
	if (!options.allowConsole) throw new Error('No email service is configured (set SMTP_USER/SMTP_PASS or RESEND_API_KEY).');
	printToConsole(message, log);
}

/** SMTP settings from the environment, or undefined when SMTP_USER/SMTP_PASS aren't both set. */
export function smtpConfigFromEnv(values: Record<string, string | undefined>): SmtpConfig | undefined {
	const user = values.SMTP_USER?.trim();
	const pass = values.SMTP_PASS?.replace(/\s+/g, '');
	if (!user || !pass) return undefined;
	const port = Number(values.SMTP_PORT?.trim() || 465);
	return {
		host: values.SMTP_HOST?.trim() || 'smtp.gmail.com',
		port: Number.isFinite(port) ? port : 465,
		user,
		pass,
		from: values.SMTP_FROM?.trim() || undefined
	};
}

export function sendEmail(message: EmailMessage): Promise<void> {
	return deliverEmail(message, {
		smtp: smtpConfigFromEnv(env),
		apiKey: env.RESEND_API_KEY,
		from: env.EMAIL_FROM,
		allowConsole: dev
	});
}

const escapeHtml = (value: string) =>
	value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

export function verificationEmail(user: { name: string; email: string }, url: string): EmailMessage {
	const name = user.name?.trim() || 'there';
	return {
		to: user.email,
		subject: 'Verify your LineFlow email',
		text: `Hi ${name},\n\nConfirm your email to finish setting up LineFlow:\n${url}\n\nThis link expires in 24 hours. If you didn't sign up, you can ignore this email.`,
		html: `<div style="font-family:system-ui,sans-serif;color:#243e32;max-width:480px">
<p>Hi ${escapeHtml(name)},</p>
<p>Confirm your email to finish setting up LineFlow.</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#244e3b;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">Verify email</a></p>
<p style="color:#54645a;font-size:14px">This link expires in 24 hours. If you didn't sign up, you can ignore this email.</p>
</div>`
	};
}

export function passwordResetEmail(user: { name: string; email: string }, url: string): EmailMessage {
	const name = user.name?.trim() || 'there';
	return {
		to: user.email,
		subject: 'Reset your LineFlow password',
		text: `Hi ${name},\n\nSomeone asked to reset the password for your LineFlow account. Choose a new password here:\n${url}\n\nThis link expires in 1 hour and works once. If you didn't ask for this, you can ignore this email; your password won't change.`,
		html: `<div style="font-family:system-ui,sans-serif;color:#243e32;max-width:480px">
<p>Hi ${escapeHtml(name)},</p>
<p>Someone asked to reset the password for your LineFlow account.</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#244e3b;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">Choose a new password</a></p>
<p style="color:#54645a;font-size:14px">This link expires in 1 hour and works once. If you didn't ask for this, you can ignore this email; your password won't change.</p>
</div>`
	};
}

/**
 * Emails a reset link. Never throws: the answer to "forgot password" must look the same whether
 * or not the account exists, so a failed send is only logged.
 */
export async function sendPasswordResetEmail(user: { name: string; email: string }, url: string, send: (message: EmailMessage) => Promise<void> = sendEmail): Promise<boolean> {
	try {
		await send(passwordResetEmail(user, url));
		return true;
	} catch (error) {
		console.error('Could not email password reset link', error instanceof Error ? error.message : error);
		return false;
	}
}

export interface InvitationDetails {
	to: string;
	organizationName: string;
	inviterName?: string;
	role: 'admin' | 'host';
	/** Absolute link to /invite/{token}. */
	url: string;
}

export function invitationEmail({ to, organizationName, inviterName, role, url }: InvitationDetails): EmailMessage {
	const who = inviterName?.trim() || 'Someone';
	const roleLabel = role === 'admin' ? 'an admin' : 'a host';
	return {
		to,
		subject: `${who} invited you to ${organizationName} on LineFlow`,
		text: `Hi,\n\n${who} invited you to join ${organizationName} on LineFlow as ${roleLabel}.\n\nAccept the invitation (new to LineFlow? you can create your account there):\n${url}\n\nAlready have an account? You can also accept it from Settings after you log in.\n\nUse this email address (${to}) when you sign up or log in. The link expires in 7 days. If you weren't expecting this, you can ignore this email.`,
		html: `<div style="font-family:system-ui,sans-serif;color:#243e32;max-width:480px">
<p>Hi,</p>
<p><strong>${escapeHtml(who)}</strong> invited you to join <strong>${escapeHtml(organizationName)}</strong> on LineFlow as ${roleLabel}.</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#244e3b;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">Accept invitation</a></p>
<p style="color:#54645a;font-size:14px">You can create your account from that link. Already have one? You'll also find this invitation in Settings after you log in. Use this email address (${escapeHtml(to)}) when you sign up or log in. The link expires in 7 days. If you weren't expecting this, you can ignore this email.</p>
</div>`
	};
}

/** Emails an invitation. Returns false instead of throwing when it can't be sent, so the link still works. */
export async function sendInvitationEmail(details: InvitationDetails, send: (message: EmailMessage) => Promise<void> = sendEmail): Promise<boolean> {
	try {
		await send(invitationEmail(details));
		return true;
	} catch (error) {
		console.error('Could not email invitation', error instanceof Error ? error.message : error);
		return false;
	}
}
