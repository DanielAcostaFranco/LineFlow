import { readHostTiming, writeHostTiming } from './mock-host-timing';
import { serviceAverage } from './service-timing';
// Mock queue service for UI 04. Replace with real API calls once the backend exists.
import { queue as campus } from './fixtures';
import type { Queue, QueueTicket } from './queue';

const queues: Record<string, Queue> = {
  CAMPUS: campus,
  FULL: { ...campus, id: 'FULL', organization: 'City Library', name: 'Passport photos', capacity: 10, waitingCount: 10 },
  PAUSED: { ...campus, id: 'PAUSED', organization: 'Tech Hub', name: 'Laptop repair', status: 'paused' },
  CLOSED: { ...campus, id: 'CLOSED', organization: 'Campus Center', name: 'Financial aid', status: 'closed', waitingCount: 0 }
};

const delay = (ms = 600) => new Promise((done) => setTimeout(done, ms));
let nextNumber = 29;
const cutoffs: Record<string, number | undefined> = {};

export const normalizeCode = (code: string) => code.trim().toUpperCase();
export const isFull = (q: Queue) => q.waitingCount >= q.capacity;
export const estimateMinutes = (q: Queue) => Math.round(q.waitingCount * q.avgServiceMinutes);

/** Returns null when no queue has this code. Code ERROR simulates a network failure. */
export async function findQueue(code: string): Promise<Queue | null> {
  await delay();
  const key = normalizeCode(code);
  if (key === 'ERROR') throw new Error('network');
  const queue = currentQueue(key);
  if (queue && cutoffs[key] !== undefined && Date.now() >= cutoffs[key]!) queue.status = 'closed';
  return queue ?? null;
}

export async function joinQueue(code: string, userId: string): Promise<QueueTicket> {
  await delay(900);
  const q = currentQueue(normalizeCode(code));
  if (!q || q.status !== 'open' || isFull(q) || (cutoffs[q.id] !== undefined && Date.now() >= cutoffs[q.id]!)) throw new Error('This queue isn’t accepting people right now.');
  const host = readHostTiming(q.id);
  if (host) {
    const used = [...host.waiting, ...host.active, ...host.samples.map(s => ({ number: s.ticket }))].map(p => Number(p.number.replace(/\D/g, '')));
    nextNumber = Math.max(nextNumber, ...used.map(n => n + 1));
  }
  const position = q.waitingCount + 1;
  const ticket: QueueTicket = {
    number: `A–${String(nextNumber++).padStart(3, '0')}`, queueId: q.id, customerId: userId,
    status: 'waiting', position, estimatedMinutes: estimateMinutes(q)
  };
  if (host) {
    host.waiting.push({ number: ticket.number, name: 'Demo customer' });
    writeHostTiming(q.id, host);
  }
  q.waitingCount = position;
  return ticket;
}

/** Keep host-created and edited queues available to the customer mock in this tab. */
export function updateMockQueue(queue: Pick<Queue, 'id' | 'name' | 'status' | 'capacity' | 'waitingCount' | 'avgServiceMinutes'>, cutoffAt?: number) {
  cutoffs[queue.id] = cutoffAt;
  queues[queue.id] = { ...campus, organization: 'Demo business', ...queue };
}

export function releaseMockPlace(queueId: string, ticketNumber?: string) {
  const host = readHostTiming(queueId);
  if (host && ticketNumber) {
    host.waiting = host.waiting.filter(p => p.number !== ticketNumber);
    host.active = host.active.filter(p => p.number !== ticketNumber);
    writeHostTiming(queueId, host);
  }
  const queue = queues[queueId];
  if (queue) queue.waitingCount = Math.max(0, queue.waitingCount - 1);
}

function currentQueue(id: string): Queue | undefined {
  const host = readHostTiming(id);
  if (host && queues[id]) {
    queues[id] = { ...queues[id], status: host.status, capacity: host.capacity, waitingCount: host.waiting.length, avgServiceMinutes: serviceAverage(host.samples, host.initialMinutes).minutes };
    cutoffs[id] = host.day?.cutoffAt;
  }
  return queues[id];
}
