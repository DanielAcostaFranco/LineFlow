import { businessDate, freezeCutoff, serviceAverage, type DailyCutoff, type ServiceSample } from './service-timing';
export interface Person { number: string; name: string; startedAt?: number }
export interface HostTiming {
  waiting: Person[];
  active: Person[];
  samples: ServiceSample[];
  status: 'open' | 'paused' | 'closed';
  initialMinutes: number;
  closingTime: string;
  timeZone: string;
  slots: number;
  capacity: number;
  day: DailyCutoff | null;
  closedForDay: string | null;
}
export type HostAction = { type: 'capacity'; value: number } | { type: 'open' | 'paused' | 'closed' | 'call' } | { type: 'serve' | 'complete' | 'skip'; ticket: string };

export function refreshTiming(state: HostTiming, now: number): HostTiming {
  const next = structuredClone(state);
  const date = businessDate(now, next.timeZone);
  if (next.day && next.day.date !== date) {
    next.day = null;
    next.status = 'closed'; // A new business day always requires an explicit Start.
  }
  if (next.day && now >= next.day.cutoffAt) {
    next.status = 'closed';
    next.closedForDay = date;
  }
  return next;
}

export function applyHostAction(state: HostTiming, action: HostAction, now: number): HostTiming {
  const next = refreshTiming(state, now);
  if (action.type === 'open') {
    const date = businessDate(now, next.timeZone);
    if (next.closedForDay === date) throw new Error('Admission is closed for today. Existing customers can still be served.');
    next.day ??= freezeCutoff(now, next.timeZone, next.closingTime, serviceAverage(next.samples, next.initialMinutes).minutes);
    if (now >= next.day.cutoffAt) throw new Error('Today’s cutoff has passed. Existing customers can still be served.');
    next.status = 'open';
  } else if (action.type === 'paused') {
    if (next.status !== 'open') throw new Error('Only an open queue can be paused.');
    next.status = 'paused';
  } else if (action.type === 'closed') {
    next.status = 'closed';
    next.closedForDay = businessDate(now, next.timeZone);
  } else if (action.type === 'capacity') {
    if (!Number.isInteger(action.value) || action.value < Math.max(1, next.waiting.length) || action.value > 500) throw new Error('Capacity must be a whole number from 1 to 500 and cannot be less than the waiting count.');
    next.capacity = action.value;
  } else if (action.type === 'call') {
    if (!next.waiting.length || next.active.length >= next.slots) throw new Error('No service slot is available.');
    next.active.push(next.waiting.shift()!);
  } else if ('ticket' in action) {
    const person = next.active.find(p => p.number === action.ticket);
    if (!person) throw new Error('This customer is no longer active.');
    if (action.type === 'serve') {
      if (person.startedAt !== undefined) throw new Error('Service has already started.');
      person.startedAt = now;
    } else {
      if (action.type === 'complete') {
        if (person.startedAt === undefined || now <= person.startedAt) throw new Error('Start service before completing this customer.');
        next.samples = [...next.samples, { ticket: person.number, startedAt: person.startedAt, endedAt: now }].slice(-20);
      }
      next.active = next.active.filter(p => p.number !== action.ticket);
    }
  }
  return next;
}

const key = (id: string) => `lineflow-host-timing-v1:${id}`;
export function readHostTiming(id: string): HostTiming | null {
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem(key(id));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as HostTiming;
    if (!Array.isArray(value.waiting) || !Array.isArray(value.active) || !Array.isArray(value.samples) || !value.timeZone || !Number.isFinite(value.initialMinutes) || value.initialMinutes <= 0) throw new Error();
    const refreshed = refreshTiming(value, Date.now());
    if (refreshed.status !== value.status || refreshed.day?.date !== value.day?.date || refreshed.closedForDay !== value.closedForDay) writeHostTiming(id, refreshed);
    return refreshed;
  } catch { throw new Error('Saved demo data could not be read. Reset this demo queue to continue.'); }
}
export function writeHostTiming(id: string, state: HostTiming) {
  if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key(id), JSON.stringify(state));
}
