import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('$app/env/private', () => ({}));

const { invitationEmail, sendInvitationEmail } = await import('./email');

const details = {
  to: 'new.host@example.com',
  organizationName: 'Tacos & Co',
  inviterName: 'Ana <Admin>',
  role: 'host' as const,
  url: 'https://lineflow.example/invite/abc123'
};

describe('invitation email', () => {
  it('says who invited them, to which business and role, with the accept link', () => {
    const message = invitationEmail(details);
    expect(message.to).toBe('new.host@example.com');
    expect(message.subject).toBe('Ana <Admin> invited you to Tacos & Co on LineFlow');
    expect(message.text).toContain('as a host');
    expect(message.text).toContain('https://lineflow.example/invite/abc123');
    expect(message.text).toContain('(new.host@example.com)');
    // Names are escaped in the HTML version.
    expect(message.html).toContain('Ana &lt;Admin&gt;');
    expect(message.html).toContain('Tacos &amp; Co');
    expect(message.html).toContain('href="https://lineflow.example/invite/abc123"');
  });

  it('reads well without an inviter name and for admins', () => {
    const message = invitationEmail({ ...details, inviterName: '  ', role: 'admin' });
    expect(message.subject).toBe('Someone invited you to Tacos & Co on LineFlow');
    expect(message.text).toContain('as an admin');
  });

  it('reports whether the email went out, without throwing', async () => {
    const sent: string[] = [];
    expect(await sendInvitationEmail(details, async (m) => { sent.push(m.to); })).toBe(true);
    expect(sent).toEqual(['new.host@example.com']);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendInvitationEmail(details, async () => { throw new Error('SMTP down'); })).toBe(false);
    quiet.mockRestore();
  });
});
