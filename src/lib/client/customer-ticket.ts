// Shapes and helpers for the customer join / ticket page.
export interface PublicQueueView {
  queue: {
    id: string; name: string; status: 'open' | 'paused' | 'closed'; capacity: number; serviceSlots: number;
    averageServiceMinutes: number; customerAccess: 'guest' | 'account' | 'verified_account' | 'organization_email';
    allowedEmailDomains: string[];
  };
  organization: { name: string; logo: string | null; brandColor: string | null };
  waitingCount: number;
  calledCount: number;
  minutesPerCustomer: number;
  myEntry: CustomerEntry | null;
  serverTime: string;
}

export interface CustomerEntry {
  id: string;
  ticketCode: string;
  status: 'waiting' | 'called' | 'completed' | 'skipped' | 'no_show' | 'left' | 'closed';
  position: number | null;
  customerName: string;
  /** Set when staff press "Start serving": the customer is at the counter. */
  serviceStartedAt?: string;
}

/** Rough wait: people ahead × minutes each, shared across the counters serving at once. */
export function estimatedWaitMinutes(position: number | null, minutesPerCustomer: number, serviceSlots: number) {
  if (!position || position <= 1) return 0;
  return Math.max(1, Math.round(((position - 1) * minutesPerCustomer) / Math.max(1, serviceSlots)));
}

export const finalMessages: Record<string, { title: string; body: string }> = {
  completed: { title: 'You’ve been served', body: 'Thanks for coming today!' },
  no_show: { title: 'You missed your turn', body: 'You were called but didn’t come to the counter. You can join the line again.' },
  skipped: { title: 'Your turn was skipped', body: 'Ask the staff if you think this was a mistake, or join the line again.' },
  left: { title: 'You left the line', body: 'Your place has been released.' },
  closed: { title: 'This line was closed', body: 'The business closed this line, so your ticket ended.' }
};
