import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('$app/env/private', () => ({}));

const { passwordResetEmail, sendPasswordResetEmail } = await import('./email');

const user = { name: 'Ana <script>', email: 'ana@example.com' };
const url = 'https://lineflow.example/api/auth/reset-password/tok123?callbackURL=%2Freset-password';

describe('password reset email', () => {
  it('goes to the account email with the one-time link and its expiry', () => {
    const message = passwordResetEmail(user, url);
    expect(message.to).toBe('ana@example.com');
    expect(message.subject).toBe('Reset your LineFlow password');
    expect(message.text).toContain(url);
    expect(message.text).toContain('expires in 1 hour');
    expect(message.html).toContain(url.replace('&', '&amp;'));
  });

  it('escapes the name in the HTML and falls back when there is none', () => {
    expect(passwordResetEmail(user, url).html).toContain('Ana &lt;script&gt;');
    expect(passwordResetEmail(user, url).html).not.toContain('<script>');
    expect(passwordResetEmail({ name: ' ', email: 'x@y.co' }, url).text).toMatch(/^Hi there,/);
  });

  it('never throws, so the forgot-password answer is the same either way', async () => {
    const sent = vi.fn(async () => {});
    await expect(sendPasswordResetEmail(user, url, sent)).resolves.toBe(true);
    expect(sent).toHaveBeenCalledWith(expect.objectContaining({ to: 'ana@example.com' }));

    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(sendPasswordResetEmail(user, url, async () => { throw new Error('SMTP down'); })).resolves.toBe(false);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
