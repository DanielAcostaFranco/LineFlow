import { updateMockQueue } from './mock-queue-service';
// Mock host data and sign-in for UI 06. No real authentication, permissions or database writes.
export type HostQueueStatus = 'open' | 'paused' | 'closed';

export interface HostQueue {
  id: string;
  name: string;
  status: HostQueueStatus;
  capacity: number;
  waitingCount: number;
  servingCount: number;
  avgServiceMinutes: number;
}

// One fixture list feeds both the summary counts and the queue cards, so they always agree.
export const hostQueueFixtures: HostQueue[] = [
  { id: 'CAMPUS', name: 'Student services', status: 'open', capacity: 25, waitingCount: 3, servingCount: 1, avgServiceMinutes: 5 },
  { id: 'ADVISE', name: 'Academic advising', status: 'open', capacity: 15, waitingCount: 9, servingCount: 2, avgServiceMinutes: 8 },
  { id: 'IDCARD', name: 'ID card desk', status: 'paused', capacity: 10, waitingCount: 4, servingCount: 0, avgServiceMinutes: 3 },
  { id: 'FINAID', name: 'Financial aid', status: 'closed', capacity: 20, waitingCount: 0, servingCount: 0, avgServiceMinutes: 10 }
];

export const DEMO_HOST = { email: 'host@lineflow.test', password: 'lineflow123', name: 'Sam' };

export const hostSession = $state<{ name: string | null }>({ name: null });

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Mock sign-in. Use the demo account; any email at error.test simulates a server failure. */
export async function mockHostSignIn(email: string, password: string): Promise<void> {
  await delay(800);
  if (email.toLowerCase().endsWith('@error.test')) throw new Error('server');
  if (email.toLowerCase() !== DEMO_HOST.email || password !== DEMO_HOST.password) throw new Error('credentials');
  hostSession.name = DEMO_HOST.name;
}

export type DashboardMode = 'normal' | 'empty' | 'error';

let queues = hostQueueFixtures.map((q) => ({ ...q }));

export async function fetchHostQueues(mode: DashboardMode = 'normal'): Promise<HostQueue[]> {
  await delay(700);
  if (mode === 'error') throw new Error('network');
  return mode === 'empty' ? [] : queues.map((q) => ({ ...q }));
}

/** New mock queues always start closed with nobody waiting. */
export async function createHostQueue(name: string, capacity: number): Promise<HostQueue> {
  await delay(600);
  const id = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) + String(queues.length + 1);
  const queue: HostQueue = { id, name, status: 'closed', capacity, waitingCount: 0, servingCount: 0, avgServiceMinutes: 5 };
  queues = [...queues, queue];
  updateMockQueue(queue);
  return { ...queue };
}

export function validateQueueForm(name: string, capacity: string, existing: HostQueue[]) {
  const errors: { name?: string; capacity?: string } = {};
  const trimmed = name.trim();
  if (trimmed.length < 3) errors.name = 'Enter a queue name of at least 3 characters.';
  else if (trimmed.length > 40) errors.name = 'Keep the name to 40 characters or fewer.';
  else if (existing.some((q) => q.name.toLowerCase() === trimmed.toLowerCase())) errors.name = 'You already have a queue with this name.';
  const n = Number(capacity);
  if (capacity.trim() === '' || !Number.isInteger(n)) errors.capacity = 'Enter capacity as a whole number.';
  else if (n < 1 || n > 500) errors.capacity = 'Capacity must be between 1 and 500.';
  return errors;
}

// ---- UI 07: queue detail and controls (local mock state only) ----
export interface QueueEntry { number: string; name: string; joinedMinutesAgo: number }
export interface QueueDetail { queue: HostQueue; nowServing: QueueEntry | null; waiting: QueueEntry[] }

const NAMES = ['Alex R.', 'Jordan P.', 'Sam K.', 'Taylor M.', 'Riley S.', 'Casey L.', 'Morgan D.', 'Jamie T.', 'Avery N.', 'Quinn B.'];

function entry(index: number): QueueEntry {
  return { number: `A–${String(21 + index).padStart(3, '0')}`, name: NAMES[index % NAMES.length], joinedMinutesAgo: Math.max(1, 30 - index * 3) };
}

/** Builds the detail view from the same fixture the dashboard uses, so counts match. */
export async function fetchQueueDetail(id: string, fail = false): Promise<QueueDetail | null> {
  await delay(600);
  if (fail) throw new Error('network');
  const queue = queues.find((q) => q.id === id);
  if (!queue) return null;
  const serving = Math.min(queue.servingCount, 1);
  return {
    queue: { ...queue },
    nowServing: serving ? entry(0) : null,
    waiting: Array.from({ length: queue.waitingCount }, (_, i) => entry(i + serving))
  };
}

/** Saves settings or status to the mock store. failNext simulates a save error. */
export async function saveHostQueue(next: HostQueue, failNext = false): Promise<HostQueue> {
  await delay(700);
  if (failNext) throw new Error('save');
  queues = queues.map((q) => (q.id === next.id ? { ...next } : q));
  updateMockQueue(next);
  return { ...next };
}

export function validateSettings(capacity: string, avgMinutes: string, waitingNow: number) {
  const errors: { capacity?: string; avgMinutes?: string } = {};
  const c = Number(capacity);
  if (capacity.trim() === '' || !Number.isInteger(c)) errors.capacity = 'Enter capacity as a whole number.';
  else if (c < 1 || c > 500) errors.capacity = 'Capacity must be between 1 and 500.';
  else if (c < waitingNow) errors.capacity = `Capacity can’t be lower than the ${waitingNow} people already waiting.`;
  const m = Number(avgMinutes);
  if (avgMinutes.trim() === '' || !Number.isInteger(m)) errors.avgMinutes = 'Enter minutes as a whole number.';
  else if (m < 1 || m > 120) errors.avgMinutes = 'Average service time must be between 1 and 120 minutes.';
  return errors;
}
