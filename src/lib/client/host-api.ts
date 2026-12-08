// Fetch helpers for the host queue screen. Errors come back as { error: { code, message } }.
export interface HostEntry {
  id: string;
  ticketCode: string;
  customerName: string;
  status: string;
  joinedAt: string;
  calledAt?: string;
  serviceStartedAt?: string;
  position?: number;
}

export interface HostQueueDetail {
  queue: {
    id: string; name: string; status: 'open' | 'paused' | 'closed'; capacity: number; serviceSlots: number;
    /** Configured fallback (what Settings edits). */
    averageServiceMinutes: number;
    /** What the line is running at now: learned from recent services, else the configured value. */
    estimatedServiceMinutes: number;
    visibility: 'public' | 'private'; timezone: string; admissionClosedOn?: string;
  };
  called: HostEntry[];
  waiting: HostEntry[];
  canAdminister: boolean;
  timing: { averageMinutes: number; measured: boolean; sampleCount: number; completedCount: number };
  ratings: { average: number | null; count: number; recent: { ticketCode: string; stars: number; comment?: string; ratedAt: string }[] };
  serverTime: string;
}

export class HostApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function hostRequest<T = unknown>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new HostApiError('NETWORK', 'You’re offline or LineFlow can’t be reached. Try again.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new HostApiError(payload?.error?.code ?? 'UNKNOWN', payload?.error?.message ?? 'Something went wrong. Try again.');
  }
  return payload as T;
}

export function elapsedLabel(fromIso: string, nowMs: number) {
  const seconds = Math.max(0, Math.floor((nowMs - Date.parse(fromIso)) / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export function waitedLabel(fromIso: string, nowMs: number) {
  const minutes = Math.max(0, Math.round((nowMs - Date.parse(fromIso)) / 60_000));
  return minutes < 1 ? 'just now' : `${minutes} min ago`;
}
