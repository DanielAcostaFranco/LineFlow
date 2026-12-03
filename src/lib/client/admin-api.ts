// Small fetch helper for the admin page. The server's endpoint() wrapper returns
// { error: { code, message } } on failure; this turns that into an AdminApiError.
export type MemberRole = 'admin' | 'host';

export interface AdminMember { userId: string; role: MemberRole; name: string; email: string; isOwner: boolean; joinedAt: string }
export interface AdminInvitation { id: string; email: string; role: MemberRole; expiresAt: string; createdAt: string }
export interface AdminQueue {
  id: string; name: string; status: 'open' | 'paused' | 'closed'; visibility: 'public' | 'private';
  capacity: number; averageServiceMinutes: number; hostIds: string[]; waitingCount: number; calledCount: number;
}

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
