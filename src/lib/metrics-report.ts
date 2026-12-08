/**
 * Admin metrics report: visits grouped by hour, day, week or month in the business's timezone,
 * plus a weekday × hour "peak times" grid. Pure functions; the server loads the visits.
 *
 * Every visit is counted in the period it **joined** (its cohort): a customer who joined at
 * 9:55 and was called at 10:05 counts toward 9:00–10:00, wait included.
 */

export type MetricsGroupBy = 'hour' | 'day' | 'week' | 'month';

/** The fields of a visit the report reads (ISO timestamps). */
export interface MetricsVisit {
  queueId: string;
  status: string;
  joinedAt: string;
  calledAt?: string;
  serviceStartedAt?: string;
  completedAt?: string;
  noShowAt?: string;
  skippedAt?: string;
  leftAt?: string;
}

export interface MetricsTotals {
  customers: number;
  completed: number;
  noShows: number;
  skipped: number;
  left: number;
  /** Joined → called, over visits that were called. Null without samples. */
  averageWaitMinutes: number | null;
  longestWaitMinutes: number | null;
  waitSamples: number;
  /** Start serving → complete, over timed visits. Null without samples. */
  averageServiceMinutes: number | null;
  serviceSamples: number;
}

export interface MetricsBucket extends MetricsTotals {
  /** Sortable key: 2026-12-08T14 (hour), 2026-12-08 (day), Monday 2026-12-07 (week), 2026-12 (month). */
  key: string;
  label: string;
  /** Longer label for tooltips and the table. */
  title: string;
}

export interface MetricsReport {
  timezone: string;
  from: string;
  to: string;
  groupBy: MetricsGroupBy;
  queueId: string | null;
  totals: MetricsTotals;
  /** Same-length period right before `from`, for comparison. */
  previous: MetricsTotals & { from: string; to: string };
  buckets: MetricsBucket[];
  /** peak[weekday][hour]: customers who joined then. Weekday 0 = Monday. */
  peak: number[][];
  busiest: { weekday: number; hour: number; customers: number } | null;
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const MAX_RANGE_DAYS = 400;
export const MAX_HOURLY_DAYS = 31;

// ---------------------------------------------------------------------------
// Calendar dates (YYYY-MM-DD) and the business timezone
// ---------------------------------------------------------------------------

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday. */
function weekdayOf(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let value = formatters.get(timeZone);
  if (!value) {
    value = new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    formatters.set(timeZone, value);
  }
  return value;
}

/** Wall-clock date and hour of an instant in the timezone. */
export function localParts(instant: number, timeZone: string): { date: string; hour: number; minute: number; second: number } {
  const parts = formatter(timeZone).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    hour: Number(part('hour')) % 24,
    minute: Number(part('minute')),
    second: Number(part('second'))
  };
}

/** The instant a calendar date starts (local midnight) in the timezone. */
export function startOfDay(date: string, timeZone: string): number {
  const target = Date.parse(`${date}T00:00:00Z`);
  let result = target;
  for (let i = 0; i < 4; i++) {
    const p = localParts(result, timeZone);
    const wall = Date.parse(`${p.date}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:${String(p.second).padStart(2, '0')}Z`);
    if (wall === target) return result;
    result += target - wall;
  }
  return result;
}

export function todayIn(timeZone: string, now = Date.now()): string {
  return localParts(now, timeZone).date;
}

// ---------------------------------------------------------------------------
// Buckets
// ---------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function hourLabel(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${hour < 12 ? 'am' : 'pm'}`;
}

function dayLabel(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

function bucketKey(date: string, hour: number, groupBy: MetricsGroupBy): string {
  switch (groupBy) {
    case 'hour': return `${date}T${String(hour).padStart(2, '0')}`;
    case 'day': return date;
    case 'week': return addDays(date, -weekdayOf(date));
    case 'month': return date.slice(0, 7);
  }
}

function bucketLabels(key: string, groupBy: MetricsGroupBy, singleDay: boolean): { label: string; title: string } {
  switch (groupBy) {
    case 'hour': {
      const date = key.slice(0, 10);
      const hour = Number(key.slice(11));
      const range = `${hourLabel(hour)}–${hourLabel((hour + 1) % 24)}`;
      return { label: singleDay ? hourLabel(hour) : `${dayLabel(date)} ${hourLabel(hour)}`, title: `${SHORT_DAYS[weekdayOf(date)]} ${dayLabel(date)}, ${range}` };
    }
    case 'day':
      return { label: dayLabel(key), title: `${WEEKDAYS[weekdayOf(key)]}, ${dayLabel(key)}` };
    case 'week':
      return { label: dayLabel(key), title: `Week of ${dayLabel(key)}, ${key.slice(0, 4)}` };
    case 'month': {
      const [year, month] = key.split('-').map(Number);
      return { label: MONTHS[month - 1], title: `${MONTHS[month - 1]} ${year}` };
    }
  }
}

/** Every bucket key in the range, in order, so empty periods still show. */
export function bucketKeys(from: string, to: string, groupBy: MetricsGroupBy): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (groupBy === 'hour') {
      for (let hour = 0; hour < 24; hour++) keys.push(bucketKey(date, hour, 'hour'));
      continue;
    }
    const key = bucketKey(date, 0, groupBy);
    if (!seen.has(key)) { seen.add(key); keys.push(key); }
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Totals
// ---------------------------------------------------------------------------

function minutesBetween(start?: string, end?: string): number | null {
  if (!start || !end) return null;
  const value = (Date.parse(end) - Date.parse(start)) / 60_000;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

class Accumulator {
  customers = 0; completed = 0; noShows = 0; skipped = 0; left = 0;
  waitTotal = 0; waitSamples = 0; longestWait: number | null = null;
  serviceTotal = 0; serviceSamples = 0;

  add(visit: MetricsVisit) {
    this.customers++;
    if (visit.completedAt || visit.status === 'completed') this.completed++;
    if (visit.noShowAt || visit.status === 'no_show') this.noShows++;
    if (visit.skippedAt || visit.status === 'skipped') this.skipped++;
    if (visit.leftAt || visit.status === 'left') this.left++;
    const wait = minutesBetween(visit.joinedAt, visit.calledAt);
    if (wait !== null) {
      this.waitTotal += wait;
      this.waitSamples++;
      this.longestWait = Math.max(this.longestWait ?? 0, wait);
    }
    const service = minutesBetween(visit.serviceStartedAt, visit.completedAt);
    if (service !== null) {
      this.serviceTotal += service;
      this.serviceSamples++;
    }
  }

  totals(): MetricsTotals {
    return {
      customers: this.customers, completed: this.completed, noShows: this.noShows, skipped: this.skipped, left: this.left,
      averageWaitMinutes: this.waitSamples ? this.waitTotal / this.waitSamples : null,
      longestWaitMinutes: this.longestWait,
      waitSamples: this.waitSamples,
      averageServiceMinutes: this.serviceSamples ? this.serviceTotal / this.serviceSamples : null,
      serviceSamples: this.serviceSamples
    };
  }
}

export interface ReportOptions {
  timezone: string;
  from: string;
  to: string;
  groupBy: MetricsGroupBy;
  queueId?: string | null;
}

/**
 * Builds the report from the visits that joined in [from, to] and in the previous period of the
 * same length. Visits outside both are ignored, so callers may pass a wider set.
 */
export function buildMetricsReport(visits: MetricsVisit[], options: ReportOptions): MetricsReport {
  const { timezone, from, to, groupBy } = options;
  const days = daysBetween(from, to) + 1;
  const previousFrom = addDays(from, -days);
  const previousTo = addDays(from, -1);
  const keys = bucketKeys(from, to, groupBy);
  const buckets = new Map(keys.map((key) => [key, new Accumulator()]));
  const total = new Accumulator();
  const previous = new Accumulator();
  const peak = WEEKDAYS.map(() => Array<number>(24).fill(0));

  for (const visit of visits) {
    const joined = Date.parse(visit.joinedAt);
    if (!Number.isFinite(joined)) continue;
    const { date, hour } = localParts(joined, timezone);
    if (date >= from && date <= to) {
      total.add(visit);
      buckets.get(bucketKey(date, hour, groupBy))?.add(visit);
      peak[weekdayOf(date)][hour]++;
    } else if (date >= previousFrom && date <= previousTo) {
      previous.add(visit);
    }
  }

  let busiest: MetricsReport['busiest'] = null;
  peak.forEach((hours, weekday) => hours.forEach((customers, hour) => {
    if (customers > 0 && (!busiest || customers > busiest.customers)) busiest = { weekday, hour, customers };
  }));

  return {
    timezone, from, to, groupBy, queueId: options.queueId ?? null,
    totals: total.totals(),
    previous: { ...previous.totals(), from: previousFrom, to: previousTo },
    buckets: keys.map((key) => ({ key, ...bucketLabels(key, groupBy, days === 1), ...buckets.get(key)!.totals() })),
    peak,
    busiest
  };
}

/** Suggested grouping for a range length: hours for a day or two, then days, weeks, months. */
export function defaultGroupBy(days: number): MetricsGroupBy {
  if (days <= 2) return 'hour';
  if (days <= 45) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}
