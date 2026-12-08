import { describe, expect, it } from 'vitest';
import { buildDailySummaries, businessDayStart, estimateFromSummaries, firstDayToRebuild } from './queue-daily-summaries';
import type { QueueEntry, QueueRecord } from './queue-domain';
const queue = { id: 'q', organizationId: 'org', timezone: 'America/Boise', status: 'open', averageServiceMinutes: 5 } as QueueRecord;
const now = Date.parse('2026-12-04T17:00:00Z');
const visit = (id: string, minutes: number, day = '03'): QueueEntry => ({
  id, queueId: 'q', customerId: id, customerName: 'Test', ticketCode: id, status: 'completed',
  joinedAt: `2026-12-${day}T16:00:00Z`, calledAt: `2026-12-${day}T16:10:00Z`,
  serviceStartedAt: `2026-12-${day}T16:15:00Z`, completedAt: new Date(Date.parse(`2026-12-${day}T16:15:00Z`) + minutes * 60000).toISOString()
});
describe('daily summaries', () => {
  it('goes back to a draft for today when an admin reopens the queue the same day', () => {
    const yesterday = [visit('a', 6), visit('b', 9), visit('c', 12)];
    const today = [...yesterday, visit('d', 4, '04')];
    const closed = buildDailySummaries({ ...queue, status: 'paused', admissionClosedOn: '2026-12-04' }, today, [], now);
    expect(closed[1]).toMatchObject({ status: 'finalized', totalPeopleServed: 1, openingEstimateSeconds: 540 });
    const reopened = buildDailySummaries(queue, today, closed, now);
    expect(reopened[1]).toMatchObject({ status: 'draft', finalizedAt: null, totalPeopleServed: 1, openingEstimateSeconds: 540, estimateSourceDate: '2026-12-03' });
    expect(estimateFromSummaries(queue, today, reopened, now)).toBe(9);
  });
  it('seeds tomorrow from the actual whole-day mean, not a fixed 20 minutes', () => {
    const entries = [visit('a', 6), visit('b', 9), visit('c', 12)];
    const summaries = buildDailySummaries(queue, entries, [], now);
    expect(summaries[0]).toMatchObject({ totalPeopleServed: 3, timedServiceCount: 3, totalServiceSeconds: 1620, averageServiceSeconds: 540, status: 'finalized', peakWaitingCount: 3, peakFirstOccurredAt: '2026-12-03T16:00:00.000Z' });
    expect(summaries[1]).toMatchObject({ openingEstimateSeconds: 540, estimateSourceDate: '2026-12-03' });
    expect(estimateFromSummaries(queue, entries, summaries, now)).toBe(9);
    expect(buildDailySummaries(queue, entries, summaries, now)).toEqual(summaries);
  });
  it('switches after three valid completions today and keeps the opening snapshot', () => {
    const yesterday = [visit('a', 6), visit('b', 9), visit('c', 12)];
    const opening = buildDailySummaries(queue, yesterday, [], now);
    const entries = [...yesterday, visit('d', 2, '04'), visit('e', 4, '04')];
    expect(estimateFromSummaries(queue, entries, opening, now)).toBe(9);
    entries.push(visit('f', 6, '04'));
    const summaries = buildDailySummaries(queue, entries, opening, now);
    expect(estimateFromSummaries(queue, entries, summaries, now)).toBe(4);
    expect(summaries[1].openingEstimateSeconds).toBe(540);
  });
  it('excludes invalid timings and no-shows without losing served counts', () => {
    const invalid = { ...visit('a', 2), serviceStartedAt: undefined };
    const entries = [invalid, { ...visit('b', 2), status: 'no_show' as const }];
    const summaries = buildDailySummaries(queue, entries, [], now);
    expect(summaries[0]).toMatchObject({ totalPeopleServed: 1, timedServiceCount: 0, averageServiceSeconds: null });
    expect(summaries[1]).toMatchObject({ openingEstimateSeconds: 300, estimateSourceDate: null });
  });
  it('does not finalize while previous-day visitors remain active', () => {
    const waiting = { ...visit('a', 2), status: 'waiting' as const, calledAt: undefined, serviceStartedAt: undefined, completedAt: undefined };
    const summaries = buildDailySummaries(queue, [waiting], [], now);
    expect(summaries[0].status).toBe('draft');
    expect(summaries[1]).toMatchObject({ peakWaitingCount: 1, peakFirstOccurredAt: '2026-12-04T07:00:00.000Z' });
  });
  it('falls back to the latest qualified finalized day across empty days', () => {
    const entries = [visit('a', 6, '02'), visit('b', 9, '02'), visit('c', 12, '02')];
    const previous = buildDailySummaries(queue, entries, [], now - 86400000);
    const summaries = buildDailySummaries(queue, entries, previous, now);
    expect(summaries.at(-1)).toMatchObject({ estimateSourceDate: '2026-12-02', openingEstimateSeconds: 540 });
  });
  it('daily totals retain all services even when live estimates use only twenty', () => {
    const entries = [visit('old', 30, '04'), ...Array.from({length: 20}, (_, i) => ({ ...visit(String(i), 2, '04'), serviceStartedAt: '2026-12-04T16:46:00Z', completedAt: '2026-12-04T16:48:00Z' }))];
    const summaries = buildDailySummaries(queue, entries, [], now);
    expect(summaries[0].timedServiceCount).toBe(21);
    expect(summaries[0].totalServiceSeconds).toBe(4200);
    expect(estimateFromSummaries(queue, entries, summaries, now)).toBe(2);
  });
});

describe('incremental rebuild', () => {
  const history = [
    visit('a', 6, '01'), visit('b', 9, '01'), visit('c', 12, '01'),
    visit('d', 3, '02'),
    // Joined on the 2nd and still waiting past midnight: counts toward the 3rd's peak.
    { ...visit('late', 4, '02'), joinedAt: '2026-12-03T06:30:00Z', calledAt: '2026-12-03T16:05:00Z', serviceStartedAt: '2026-12-03T16:05:00Z', completedAt: '2026-12-03T16:09:00Z' },
    visit('e', 5, '03'), visit('f', 7, '03'),
    visit('g', 2, '04'), { ...visit('h', 2, '04'), status: 'waiting' as const, calledAt: undefined, serviceStartedAt: undefined, completedAt: undefined }
  ];
  const full = buildDailySummaries(queue, history, [], now);
  // What reconcile reads for `from`: visits joined since it started plus older ones still waiting then.
  const window = (from: string) => {
    const start = businessDayStart(from, queue.timezone);
    return history.filter(e => Date.parse(e.joinedAt) >= start || [e.calledAt, e.skippedAt, e.noShowAt, e.leftAt, e.closedAt, e.completedAt].some(t => t && Date.parse(t) >= start));
  };

  it('rebuilds only the open days, with the same result as a full rebuild', () => {
    for (const from of ['2026-12-02', '2026-12-03', '2026-12-04']) {
      const settled = full.filter(s => s.businessDate < from);
      const rebuilt = buildDailySummaries(queue, window(from), [...settled, ...full.filter(s => s.businessDate >= from)], now, from);
      expect(rebuilt).toEqual(full.filter(s => s.businessDate >= from));
      expect(estimateFromSummaries(queue, window(from), rebuilt, now)).toBe(estimateFromSummaries(queue, history, full, now));
    }
    expect(full.find(s => s.businessDate === '2026-12-03')).toMatchObject({ peakWaitingCount: 3, status: 'finalized' }) // 'late' + e + f;
  });

  it('seeds a new day from the latest stored finalized day, without its visits', () => {
    const settled = buildDailySummaries(queue, history.slice(0, 3), [], now - 2 * 86400000);
    const summaries = buildDailySummaries(queue, [visit('g', 2, '04')], settled, now, '2026-12-04');
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ businessDate: '2026-12-04', openingEstimateSeconds: 540, estimateSourceDate: '2026-12-01' });
  });

  it('skips finalized days and starts at the earliest day that can still change', () => {
    const stored = (businessDate: string, status: 'draft' | 'finalized' = 'finalized', timezone = queue.timezone) => ({ businessDate, status, timezone });
    const today = '2026-12-04';
    expect(firstDayToRebuild(today, queue.timezone, [stored('2026-12-01'), stored('2026-12-02'), stored('2026-12-03')], [])).toBe(today);
    expect(firstDayToRebuild(today, queue.timezone, [stored('2026-12-01'), stored('2026-12-02', 'draft'), stored('2026-12-03')], [])).toBe('2026-12-02');
    // Visits on a day with no summary yet (legacy or imported history) are backfilled.
    expect(firstDayToRebuild(today, queue.timezone, [stored('2026-12-03')], ['2026-12-01', '2026-12-03'])).toBe('2026-12-01');
    expect(firstDayToRebuild(today, queue.timezone, [stored('2026-12-03', 'finalized', 'UTC')], [])).toBeUndefined();
  });
});
