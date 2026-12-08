import { businessDate, closingTimestamp, MIN_SAMPLES, serviceAverage } from '../service-timing';
import type { QueueEntry, QueueRecord } from './queue-domain';

/** Wire format uses ISO timestamps, matching existing queue records. */
export interface QueueDailySummary {
  _id: string;
  queueId: string;
  organizationId: string;
  businessDate: string;
  timezone: string;
  status: 'draft' | 'finalized';
  totalPeopleServed: number;
  timedServiceCount: number;
  totalServiceSeconds: number;
  averageServiceSeconds: number | null;
  peakWaitingCount: number;
  peakFirstOccurredAt: string | null;
  openingEstimateSeconds: number;
  estimateSourceDate: string | null;
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
}

const time = (value?: string) => value ? Date.parse(value) : NaN;

/** Local midnight (epoch ms) that starts business day `day` in `timeZone`. */
export function businessDayStart(day: string, timeZone: string) {
  let seed = Date.parse(`${day}T12:00:00Z`);
  while (businessDate(seed, timeZone) !== day) seed += businessDate(seed, timeZone) < day ? 3600000 : -3600000;
  return closingTimestamp(seed, timeZone, '00:00');
}

/**
 * First business day whose summary can still change; every earlier day is already stored and
 * finalized, so it never needs to be rebuilt. `undefined` means rebuild the whole history.
 * - today and stored drafts (e.g. a visitor still waiting) are always rebuilt;
 * - days that have visits but no stored summary (legacy or imported history) are backfilled;
 * - summaries stored under another timezone force a full rebuild, as the day boundaries moved.
 */
export function firstDayToRebuild(today: string, timeZone: string, stored: Pick<QueueDailySummary, 'businessDate' | 'status' | 'timezone'>[], visitDays: string[]) {
  if (stored.some(s => s.timezone !== timeZone)) return undefined;
  const summarized = new Set(stored.map(s => s.businessDate));
  const open = [today, ...stored.filter(s => s.status !== 'finalized').map(s => s.businessDate), ...visitDays.filter(day => !summarized.has(day))];
  return open.sort()[0];
}

/**
 * Rebuilds the daily summaries from the queue's visits.
 * With `from`, only days on or after it are rebuilt and returned: `entries` must then hold every
 * visit joined since that day started plus older visits still waiting at that moment, and
 * `previous` summaries before `from` are finalized days, used only to seed the opening estimate.
 */
export function buildDailySummaries(queue: QueueRecord, entries: QueueEntry[], previous: QueueDailySummary[], now: number, from?: string) {
  const today = businessDate(now, queue.timezone);
  const settled = from ? previous.filter(s => s.businessDate < from).sort((a, b) => a.businessDate.localeCompare(b.businessDate)) : [];
  const days = new Set([today, ...previous.map(s => s.businessDate)]);
  const events: { at: number; delta: number }[] = [];
  for (const entry of entries) {
    const joined = time(entry.joinedAt);
    if (!Number.isFinite(joined)) continue;
    days.add(businessDate(joined, queue.timezone));
    events.push({ at: joined, delta: 1 });
    const exits = [entry.calledAt, entry.skippedAt, entry.noShowAt, entry.leftAt, entry.closedAt, entry.completedAt].map(time).filter(t => Number.isFinite(t) && t >= joined);
    if (exits.length) events.push({ at: Math.min(...exits), delta: -1 });
  }
  const result: QueueDailySummary[] = [];
  for (const day of [...days].sort()) {
    if (day > today || (from && day < from)) continue;
    const old = previous.find(s => s.businessDate === day);
    const visits = entries.filter(e => Number.isFinite(time(e.joinedAt)) && businessDate(time(e.joinedAt), queue.timezone) === day);
    const completed = visits.filter(e => e.status === 'completed');
    const durations = completed.map(e => (time(e.completedAt) - time(e.serviceStartedAt)) / 1000).filter(n => Number.isFinite(n) && n > 0);
    const total = durations.reduce((sum, n) => sum + n, 0);
    let waiting = 0, peak = 0;
    let peakAt: string | null = null;
    // Same-timestamp changes are simultaneous; do not manufacture a transient peak.
    const changes = new Map<number, number>();
    for (const e of events) changes.set(e.at, (changes.get(e.at) ?? 0) + e.delta);
    const midnight = businessDayStart(day, queue.timezone);
    // Include customers carried over at local midnight, even with no events today.
    changes.set(midnight, changes.get(midnight) ?? 0);
    for (const [at, delta] of [...changes].sort((a,b) => a[0] - b[0])) {
      if (at > now) break;
      const eventDay = businessDate(at, queue.timezone);
      if (eventDay > day) break;
      waiting += delta;
      if (eventDay === day && waiting > peak) { peak = waiting; peakAt = new Date(at).toISOString(); }
    }
    const source = [...settled, ...result].reverse().find(s => s.status === 'finalized' && s.timedServiceCount >= MIN_SAMPLES && s.averageServiceSeconds !== null);
    const finalized = (day < today || queue.status === 'closed' || queue.admissionClosedOn === day) && !visits.some(e => e.status === 'waiting' || e.status === 'called');
    const stamp = new Date(now).toISOString();
    result.push({
      _id: `${queue.id}:${day}`, queueId: queue.id, organizationId: queue.organizationId,
      businessDate: day, timezone: queue.timezone, status: finalized ? 'finalized' : 'draft',
      totalPeopleServed: completed.length, timedServiceCount: durations.length, totalServiceSeconds: total,
      averageServiceSeconds: durations.length ? total / durations.length : null,
      peakWaitingCount: peak, peakFirstOccurredAt: peakAt,
      openingEstimateSeconds: old?.openingEstimateSeconds ?? source?.averageServiceSeconds ?? queue.averageServiceMinutes * 60,
      estimateSourceDate: old?.estimateSourceDate ?? (old ? null : source?.businessDate ?? null),
      createdAt: old?.createdAt ?? stamp, updatedAt: stamp,
      finalizedAt: finalized ? old?.finalizedAt ?? stamp : null
    });
  }
  return result;
}

export function estimateFromSummaries(queue: QueueRecord, entries: QueueEntry[], summaries: QueueDailySummary[], now: number) {
  const today = businessDate(now, queue.timezone);
  const opening = summaries.find(s => s.businessDate === today)?.openingEstimateSeconds ?? queue.averageServiceMinutes * 60;
  const samples = entries.filter(e => e.status === 'completed' && Number.isFinite(time(e.serviceStartedAt)) && businessDate(time(e.joinedAt), queue.timezone) === today)
    .sort((a,b) => time(a.completedAt) - time(b.completedAt))
    .map(e => ({ ticket: e.id, startedAt: time(e.serviceStartedAt), endedAt: time(e.completedAt) }));
  return serviceAverage(samples, opening / 60).minutes;
}
