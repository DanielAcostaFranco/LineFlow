import { readHostTiming, writeHostTiming, refreshTiming, applyHostAction, type HostTiming, type HostAction } from './mock-host-timing';
import { freezeCutoff, serviceAverage } from './service-timing';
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
  if (mode === 'empty') return [];
  return queues.map(q => { const timing = getTiming(q); return timingQueue(q, timing); });
}

export interface QueueDetail { queue: HostQueue; timing: HostTiming }

function getTiming(queue: HostQueue): HostTiming {
  const saved = readHostTiming(queue.id);
  if (saved) return saved;
  const now = Date.now();
  const timing: HostTiming = {
    waiting: Array.from({ length: queue.waitingCount }, (_, i) => ({ number: `A–${String(i + 23).padStart(3, '0')}`, name: ['Alex R.', 'Jordan P.', 'Taylor M.'][i % 3] })),
    active: Array.from({ length: queue.servingCount }, (_, i) => ({ number: `A–${String(i + 21).padStart(3, '0')}`, name: ['Sam K.', 'Riley S.'][i % 2] })),
    samples: [], status: queue.status, initialMinutes: 20, closingTime: '17:00', timeZone: 'America/Boise',
    capacity: queue.capacity, slots: Math.max(1, queue.servingCount), day: queue.status === 'closed' ? null : freezeCutoff(now, 'America/Boise', '17:00', 20), closedForDay: null
  };
  const refreshed = refreshTiming(timing, now);
  writeHostTiming(queue.id, refreshed);
  return refreshed;
}
function timingQueue(queue: HostQueue, timing: HostTiming): HostQueue {
  const next = { ...queue, capacity: timing.capacity, status: timing.status, waitingCount: timing.waiting.length, servingCount: timing.active.filter(p => p.startedAt !== undefined).length, avgServiceMinutes: serviceAverage(timing.samples, timing.initialMinutes).minutes };
  updateMockQueue(next, timing.day?.cutoffAt);
  return next;
}
export async function fetchQueueDetail(id: string, fail = false): Promise<QueueDetail | null> {
  await delay(600);
  if (fail) throw new Error('Couldn’t load this queue. Try again.');
  const queue = queues.find(q => q.id === id);
  if (!queue) return null;
  const timing = getTiming(queue);
  return { queue: timingQueue(queue, timing), timing };
}
export async function changeHostQueue(id: string, action: HostAction, fail = false): Promise<QueueDetail> {
  await delay(400);
  if (fail) throw new Error('Couldn’t save this change. Please retry.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('You’re offline. Reconnect before changing the queue.');
  const queue = queues.find(q => q.id === id);
  if (!queue) throw new Error('Queue not found.');
  const timing = applyHostAction(getTiming(queue), action, Date.now());
  writeHostTiming(id, timing);
  return { queue: timingQueue(queue, timing), timing };
}
export function refreshHostDetail(detail: QueueDetail): QueueDetail {
  const timing = refreshTiming(readHostTiming(detail.queue.id) ?? detail.timing, Date.now());
  return { queue: timingQueue(detail.queue, timing), timing };
}
