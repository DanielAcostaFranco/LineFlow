import { describe, expect, it } from 'vitest';
import { bucketKeys, buildMetricsReport, defaultGroupBy, isCalendarDate, startOfDay, type MetricsVisit } from './metrics-report';

const TZ = 'America/Denver';
const visit = (joinedAt: string, values: Partial<MetricsVisit> = {}): MetricsVisit =>
  ({ queueId: 'q', status: 'waiting', joinedAt, ...values });
const later = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * 60_000).toISOString();

describe('calendar helpers', () => {
  it('validates real dates only', () => {
    expect(isCalendarDate('2026-02-28')).toBe(true);
    expect(isCalendarDate('2026-02-30')).toBe(false);
    expect(isCalendarDate('12/08/2026')).toBe(false);
  });

  it('finds local midnight, across daylight saving changes', () => {
    expect(new Date(startOfDay('2026-01-15', TZ)).toISOString()).toBe('2026-01-15T07:00:00.000Z');
    expect(new Date(startOfDay('2026-07-15', TZ)).toISOString()).toBe('2026-07-15T06:00:00.000Z');
    expect(new Date(startOfDay('2026-03-08', TZ)).toISOString()).toBe('2026-03-08T07:00:00.000Z');
  });

  it('lists every bucket in the range, empty ones included', () => {
    expect(bucketKeys('2026-12-07', '2026-12-09', 'day')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09']);
    expect(bucketKeys('2026-12-07', '2026-12-08', 'hour')).toHaveLength(48);
    // Weeks start on Monday: Sun Dec 6 belongs to the week of Mon Nov 30.
    expect(bucketKeys('2026-12-06', '2026-12-14', 'week')).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(bucketKeys('2026-11-20', '2027-01-02', 'month')).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('suggests a grouping that fits the range', () => {
    expect(defaultGroupBy(1)).toBe('hour');
    expect(defaultGroupBy(7)).toBe('day');
    expect(defaultGroupBy(84)).toBe('week');
    expect(defaultGroupBy(365)).toBe('month');
  });
});

describe('buildMetricsReport', () => {
  // Tue Dec 8 2026, 9:30am Denver = 16:30Z.
  const nineThirty = '2026-12-08T16:30:00.000Z';
  const visits: MetricsVisit[] = [
    visit(nineThirty, { status: 'completed', calledAt: later(nineThirty, 10), serviceStartedAt: later(nineThirty, 12), completedAt: later(nineThirty, 17) }),
    visit(later(nineThirty, 5), { status: 'completed', calledAt: later(nineThirty, 25), completedAt: later(nineThirty, 30) }),
    visit(later(nineThirty, 40), { status: 'no_show', calledAt: later(nineThirty, 46), noShowAt: later(nineThirty, 52) }),
    visit(later(nineThirty, 60 * 5), { status: 'left', leftAt: later(nineThirty, 60 * 5 + 3) }),
    // 11:30pm Denver on Dec 8 is already Dec 9 in UTC: still Dec 8 for the business.
    visit('2026-12-09T06:30:00.000Z', { status: 'waiting' }),
    // Previous period (Dec 7) and out of range (Nov 1).
    visit('2026-12-07T17:00:00.000Z', { status: 'completed', calledAt: '2026-12-07T17:04:00.000Z' }),
    visit('2026-11-01T17:00:00.000Z')
  ];

  it('totals the range in the business timezone', () => {
    const report = buildMetricsReport(visits, { timezone: TZ, from: '2026-12-08', to: '2026-12-08', groupBy: 'hour' });
    expect(report.totals).toMatchObject({ customers: 5, completed: 2, noShows: 1, left: 1, waitSamples: 3, serviceSamples: 1 });
    expect(report.totals.averageWaitMinutes).toBeCloseTo((10 + 20 + 6) / 3);
    expect(report.totals.longestWaitMinutes).toBe(20);
    expect(report.totals.averageServiceMinutes).toBe(5);
    expect(report.previous).toMatchObject({ from: '2026-12-07', to: '2026-12-07', customers: 1, averageWaitMinutes: 4 });
  });

  it('puts each visit in the hour it joined', () => {
    const report = buildMetricsReport(visits, { timezone: TZ, from: '2026-12-08', to: '2026-12-08', groupBy: 'hour' });
    expect(report.buckets).toHaveLength(24);
    const byKey = Object.fromEntries(report.buckets.map((b) => [b.key, b.customers]));
    expect(byKey['2026-12-08T09']).toBe(2);
    expect(byKey['2026-12-08T10']).toBe(1);
    expect(byKey['2026-12-08T14']).toBe(1);
    expect(byKey['2026-12-08T23']).toBe(1);
    expect(report.buckets.find((b) => b.key === '2026-12-08T09')).toMatchObject({ label: '9am', title: 'Tue Dec 8, 9am–10am' });
  });

  it('builds the weekday × hour peak grid and finds the busiest hour', () => {
    const report = buildMetricsReport(visits, { timezone: TZ, from: '2026-12-01', to: '2026-12-08', groupBy: 'day' });
    expect(report.totals.customers).toBe(6);
    expect(report.peak[1][9]).toBe(2); // Tuesday 9am
    expect(report.peak[0][10]).toBe(1); // Monday Dec 7, 10am
    expect(report.busiest).toEqual({ weekday: 1, hour: 9, customers: 2 });
    expect(report.buckets.map((b) => b.key)).toHaveLength(8);
  });

  it('reports no averages without samples', () => {
    const report = buildMetricsReport([], { timezone: TZ, from: '2026-12-08', to: '2026-12-08', groupBy: 'day' });
    expect(report.totals).toMatchObject({ customers: 0, averageWaitMinutes: null, averageServiceMinutes: null, longestWaitMinutes: null });
    expect(report.busiest).toBeNull();
  });
});
