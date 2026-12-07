// Small fetch helper for the admin page. The server's endpoint() wrapper returns
// { error: { code, message } } on failure; this turns that into an AdminApiError.
export type MemberRole = 'admin' | 'host';

export interface AdminMember { userId: string; role: MemberRole; name: string; email: string; isOwner: boolean; joinedAt: string }
export interface AdminInvitation { id: string; email: string; role: MemberRole; expiresAt: string; createdAt: string }
export interface AdminQueue {
  id: string; name: string; status: 'open' | 'paused' | 'closed'; visibility: 'public' | 'private';
  capacity: number; serviceSlots: number; averageServiceMinutes: number; estimatedServiceMinutes: number; hostIds: string[]; waitingCount: number; calledCount: number;
  customerAccess: CustomerAccess; allowedEmailDomains: string[];
  timezone: string; admissionClosedOn?: string;
}

export type CustomerAccess = 'guest' | 'account' | 'verified_account' | 'organization_email';
export const customerAccessOptions: { value: CustomerAccess; label: string }[] = [
  { value: 'guest', label: 'Anyone: name and a quick captcha' },
  { value: 'account', label: 'Only people with an account' },
  { value: 'verified_account', label: 'Only people with a verified account' },
  { value: 'organization_email', label: 'Only verified emails from my organization' }
];

/** "byu.edu, @cs.byu.edu" → ["byu.edu", "cs.byu.edu"] */
export function parseDomains(text: string): string[] {
  return text.split(/[\s,;]+/).map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
}
export const validDomain = (domain: string) => /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain);

export class AdminApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function adminRequest<T = unknown>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new AdminApiError('NETWORK', 'We couldn’t reach LineFlow. Check your connection and try again.');
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AdminApiError(payload?.error?.code ?? 'UNKNOWN', payload?.error?.message ?? 'Something went wrong. Try again.');
  }
  return payload as T;
}

export const roleLabel = (role: MemberRole) => (role === 'admin' ? 'Admin' : 'Host');
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

/** Error for the domain list when access is limited to organization emails, or '' when it's fine. */
export function domainsError(access: CustomerAccess, text: string): string {
  if (access !== 'organization_email') return '';
  const list = parseDomains(text);
  if (list.length === 0) return 'Add your organization’s email domain, like example.edu.';
  const bad = list.find((d) => !validDomain(d));
  return bad ? `“${bad}” isn’t a domain. Use something like example.edu.` : list.length > 10 ? 'Use 10 domains or fewer.' : '';
}
