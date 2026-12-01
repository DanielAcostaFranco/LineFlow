import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ dev: true }));
vi.mock('$app/env/private', () => ({}));

const { verifyTurnstile } = await import('./captcha');
const { createRateLimiter } = await import('./rate-limit');
const { deliverEmail, smtpConfigFromEnv, verificationEmail } = await import('./email');
const { guestActor, guestIdFromToken } = await import('./guest');

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('Turnstile captcha', () => {
  it('requires a token', async () => {
    await expect(verifyTurnstile(undefined, { allowWithoutSecret: true })).rejects.toMatchObject({ code: 'CAPTCHA_REQUIRED' });
    await expect(verifyTurnstile('  ', { allowWithoutSecret: true })).rejects.toMatchObject({ code: 'CAPTCHA_REQUIRED' });
  });

  it('skips the network check without a secret only when allowed (development)', async () => {
    await expect(verifyTurnstile('token', { allowWithoutSecret: true })).resolves.toBeUndefined();
    await expect(verifyTurnstile('token', { allowWithoutSecret: false })).rejects.toMatchObject({ status: 503, code: 'CAPTCHA_UNAVAILABLE' });
  });

  it('asks Cloudflare and accepts or rejects based on the answer', async () => {
    const ok = reply({ success: true });
    await verifyTurnstile('token', { secret: 's3cret', allowWithoutSecret: false, remoteIp: '1.2.3.4', fetchImpl: ok as unknown as typeof fetch });
    const sent = (ok.mock.calls[0] as unknown as [string, RequestInit])[1].body as URLSearchParams;
    expect(Object.fromEntries(sent)).toEqual({ secret: 's3cret', response: 'token', remoteip: '1.2.3.4' });

    await expect(
      verifyTurnstile('token', { secret: 's3cret', allowWithoutSecret: false, fetchImpl: reply({ success: false }) as unknown as typeof fetch })
    ).rejects.toMatchObject({ status: 400, code: 'CAPTCHA_FAILED' });
  });

  it('fails closed when Cloudflare is unreachable', async () => {
    const down = vi.fn(async () => { throw new Error('network'); });
    await expect(
      verifyTurnstile('token', { secret: 's3cret', allowWithoutSecret: false, fetchImpl: down as unknown as typeof fetch })
    ).rejects.toMatchObject({ status: 503, code: 'CAPTCHA_UNAVAILABLE' });
  });
});

describe('rate limiter', () => {
  it('allows up to the limit per key within the window, then 429s', () => {
    let time = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => time });
    limiter.hit('ip');
    limiter.hit('ip');
    expect(() => limiter.hit('ip')).toThrow(expect.objectContaining({ status: 429 }));
    limiter.hit('other-ip');
    time = 1001;
    expect(() => limiter.hit('ip')).not.toThrow();
  });
});

describe('email delivery', () => {
  const message = verificationEmail({ name: '<Ana>', email: 'ana@example.com' }, 'https://app.test/verify?token=abc&x=1');

  it('builds a verification email with the link and escaped HTML', () => {
    expect(message.to).toBe('ana@example.com');
    expect(message.text).toContain('https://app.test/verify?token=abc&x=1');
    expect(message.html).toContain('&lt;Ana&gt;');
    expect(message.html).toContain('token=abc&amp;x=1');
  });

  it('prints to the console in development without an API key', async () => {
    const log = vi.fn();
    await deliverEmail(message, { allowConsole: true, log });
    expect(log.mock.calls[0][0]).toContain('https://app.test/verify?token=abc&x=1');
  });

  it('refuses to silently drop emails in production without an API key', async () => {
    await expect(deliverEmail(message, { allowConsole: false })).rejects.toThrow(/RESEND_API_KEY/);
  });

  it('sends through Resend when configured and surfaces failures', async () => {
    const ok = reply({ id: 'email_1' });
    await deliverEmail(message, { apiKey: 're_123', from: 'LineFlow <hi@lineflow.app>', allowConsole: false, fetchImpl: ok as unknown as typeof fetch });
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_123');
    expect(JSON.parse(init.body as string)).toMatchObject({ from: 'LineFlow <hi@lineflow.app>', to: ['ana@example.com'] });

    await expect(
      deliverEmail(message, { apiKey: 're_123', allowConsole: false, fetchImpl: reply({ message: 'bad' }, 422) as unknown as typeof fetch })
    ).rejects.toThrow(/422/);
  });

  it('flags Resend test-mode refusals and still prints the link in development', async () => {
    const refused = reply({ message: 'You can only send testing emails to your own email address', statusCode: 403 }, 403);
    const log = vi.fn();
    await expect(
      deliverEmail(message, { apiKey: 're_123', allowConsole: true, log, fetchImpl: refused as unknown as typeof fetch })
    ).rejects.toMatchObject({ status: 403, recipientNotAllowed: true });
    expect(log.mock.calls[0][0]).toContain('https://app.test/verify?token=abc&x=1');

    const prodLog = vi.fn();
    await expect(
      deliverEmail(message, { apiKey: 're_123', allowConsole: false, log: prodLog, fetchImpl: refused as unknown as typeof fetch })
    ).rejects.toMatchObject({ recipientNotAllowed: true });
    expect(prodLog).not.toHaveBeenCalled();
  });
});

describe('guest identity', () => {
  function cookieJar(initial?: string) {
    const store = new Map<string, string>(initial ? [['lf_guest', initial]] : []);
    return {
      store,
      cookies: {
        get: (name: string) => store.get(name),
        set: vi.fn((name: string, value: string) => store.set(name, value))
      } as unknown as import('@sveltejs/kit').Cookies
    };
  }

  it('issues a cookie only when asked and keeps the same id afterwards', () => {
    const jar = cookieJar();
    expect(guestActor(jar.cookies, { create: false })).toBeNull();
    const first = guestActor(jar.cookies, { create: true })!;
    expect(first).toMatchObject({ role: 'customer', isGuest: true, verifiedEmail: false });
    expect(guestActor(jar.cookies, { create: false })?.id).toBe(first.id);
  });

  it('stores only a hash of the token as the id', () => {
    const token = 'x'.repeat(43);
    expect(guestIdFromToken(token)).toMatch(/^guest_[0-9a-f]{32}$/);
    expect(guestIdFromToken(token)).not.toContain(token);
  });

  it('ignores tampered short cookies', () => {
    expect(guestActor(cookieJar('short').cookies, { create: false })).toBeNull();
  });
});

describe('SMTP (Gmail) email delivery', () => {
	const message = verificationEmail({ name: 'Ana', email: 'ana@school.edu' }, 'https://app.test/verify?token=abc');
	const smtp = { host: 'smtp.gmail.com', port: 465, user: 'lineflow.app@gmail.com', pass: 'abcdabcdabcdabcd' };

	it('reads Gmail settings from the environment with sensible defaults', () => {
		expect(smtpConfigFromEnv({})).toBeUndefined();
		expect(smtpConfigFromEnv({ SMTP_USER: 'a@gmail.com' })).toBeUndefined();
		expect(smtpConfigFromEnv({ SMTP_USER: ' a@gmail.com ', SMTP_PASS: 'abcd efgh ijkl mnop' })).toEqual({
			host: 'smtp.gmail.com', port: 465, user: 'a@gmail.com', pass: 'abcdefghijklmnop', from: undefined
		});
		expect(smtpConfigFromEnv({ SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_HOST: 'mail.x.com', SMTP_PORT: '587', SMTP_FROM: 'X <u@x.com>' }))
			.toMatchObject({ host: 'mail.x.com', port: 587, from: 'X <u@x.com>' });
	});

	it('prefers SMTP over Resend and sends from the Gmail account', async () => {
		const smtpSend = vi.fn(async () => {});
		const fetchImpl = vi.fn();
		await deliverEmail(message, { smtp, apiKey: 're_123', allowConsole: false, smtpSend, fetchImpl: fetchImpl as unknown as typeof fetch });
		expect(fetchImpl).not.toHaveBeenCalled();
		expect(smtpSend).toHaveBeenCalledWith(smtp, expect.objectContaining({ to: 'ana@school.edu', from: 'LineFlow <lineflow.app@gmail.com>' }));
	});

	it('explains a refused Gmail login and still prints the link in development', async () => {
		const smtpSend = vi.fn(async () => { throw Object.assign(new Error('Invalid login: 535'), { code: 'EAUTH', responseCode: 535 }); });
		const log = vi.fn();
		await expect(deliverEmail(message, { smtp, allowConsole: true, smtpSend, log }))
			.rejects.toMatchObject({ provider: 'smtp', status: 535, recipientNotAllowed: false, message: expect.stringMatching(/app password/) });
		expect(log.mock.calls[0][0]).toContain('https://app.test/verify?token=abc');
	});
});

