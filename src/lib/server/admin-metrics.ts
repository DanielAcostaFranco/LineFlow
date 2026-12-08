import { businessDate, closingTimestamp } from '../service-timing';
import { z } from 'zod';
import {
  addDays, buildMetricsReport, daysBetween, defaultGroupBy, isCalendarDate, MAX_HOURLY_DAYS, MAX_RANGE_DAYS, startOfDay, todayIn
} from '../metrics-report';
import { assertAdmin, parseInput, QueueError, type Actor, type Deps } from './queue-domain';

export async function getAdminMetrics(deps: Deps, actor: Actor, now = new Date()) {
  const organizationId = assertAdmin(actor, { write: false });
  const [organization, queues] = await Promise.all([
    deps.organizations.getOrganization(organizationId),
    deps.queues.listQueuesForOrganization(organizationId)
  ]);
  if (!organization) throw new QueueError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
  const end = now.toISOString();
  const start = new Date(closingTimestamp(now.getTime(), organization.timezone, '00:00')).toISOString();
  const [rows, summaries] = await Promise.all([
    deps.queues.aggregateAdminMetrics(queues.map((queue) => queue.id), start, end),
    deps.queues.listAdminDailySummaries(organizationId, queues.map((queue) => ({
      queueId: queue.id, businessDate: businessDate(now.getTime(), queue.timezone)
    })))
  ]);
  const serviceSummaryComplete = summaries.length === queues.length;
  const timedServiceCount = summaries.reduce((total, summary) => total + summary.timedServiceCount, 0);
  const totalServiceSeconds = summaries.reduce((total, summary) => total + summary.totalServiceSeconds, 0);
  const sum = (field: 'waiting' | 'called' | 'joinedToday' | 'completedToday' | 'noShowToday' | 'skippedToday' | 'leftToday' | 'waitMilliseconds' | 'waitSamples') =>
    rows.reduce((total, row) => total + row[field], 0);
  const queueWaitMinutes: Record<string, number> = {};
  for (const row of rows) {
    if (!row.oldestWaitingAt) continue;
    const elapsed = now.getTime() - Date.parse(row.oldestWaitingAt);
    if (Number.isFinite(elapsed) && elapsed >= 0) queueWaitMinutes[row.queueId] = elapsed / 60_000;
  }
  const waits = Object.values(queueWaitMinutes);
  const samples = sum('waitSamples');
  return {
    generatedAt: end, timezone: organization.timezone,
    waiting: sum('waiting'), called: sum('called'),
    longestWaitMinutes: waits.length ? Math.max(...waits) : null,
    joinedToday: sum('joinedToday'), completedToday: sum('completedToday'),
    noShowToday: sum('noShowToday'), skippedToday: sum('skippedToday'), leftToday: sum('leftToday'),
    averageWaitMinutes: samples ? sum('waitMilliseconds') / samples / 60_000 : null,
    serviceSummaryComplete, timedServiceCount,
    averageServiceMinutes: serviceSummaryComplete && timedServiceCount ? totalServiceSeconds / timedServiceCount / 60 : null,
    queueWaitMinutes
  };
}

const calendarDate = z.string().refine(isCalendarDate, 'Use a date like 2026-12-08.');
const metricsQuery = z.object({
  from: calendarDate.optional(),
  to: calendarDate.optional(),
  groupBy: z.enum(['hour', 'day', 'week', 'month']).optional(),
  queueId: z.string().trim().min(1).max(100).optional()
});

/** Reads the report filters from URL search params (empty values count as missing). */
export function metricsQueryFromSearch(params: URLSearchParams) {
  const value = (name: string) => params.get(name)?.trim() || undefined;
  return { from: value('from'), to: value('to'), groupBy: value('groupBy'), queueId: value('queueId') };
}

/**
 * Admin metrics for a date range (business timezone), grouped by hour, day, week or month,
 * for every queue or one. Defaults to the last 7 days by day.
 */
export async function getMetricsReport(deps: Deps, actor: Actor, input: unknown, now = new Date()) {
  const organizationId = assertAdmin(actor, { write: false });
  const query = parseInput(metricsQuery, input);
  const [organization, queues] = await Promise.all([
    deps.organizations.getOrganization(organizationId),
    deps.queues.listQueuesForOrganization(organizationId)
  ]);
  if (!organization) throw new QueueError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
  const timezone = organization.timezone;
  const to = query.to ?? todayIn(timezone, now.getTime());
  const from = query.from ?? addDays(to, -6);
  const days = daysBetween(from, to) + 1;
  if (days < 1) throw new QueueError(400, 'INVALID_INPUT', 'The start date must be on or before the end date.');
  if (days > MAX_RANGE_DAYS) throw new QueueError(400, 'INVALID_INPUT', `Pick a range of ${MAX_RANGE_DAYS} days or fewer.`);
  const groupBy = query.groupBy ?? defaultGroupBy(days);
  if (groupBy === 'hour' && days > MAX_HOURLY_DAYS) {
    throw new QueueError(400, 'INVALID_INPUT', `Group by hour works for up to ${MAX_HOURLY_DAYS} days. Pick a shorter range or group by day.`);
  }
  let queueIds = queues.map((queue) => queue.id);
  if (query.queueId) {
    if (!queueIds.includes(query.queueId)) throw new QueueError(404, 'QUEUE_NOT_FOUND', 'Queue not found.');
    queueIds = [query.queueId];
  }
  // Load this range and the same-length period before it (for the comparison).
  const start = new Date(startOfDay(addDays(from, -days), timezone)).toISOString();
  const end = new Date(startOfDay(addDays(to, 1), timezone)).toISOString();
  const visits = await deps.queues.listVisitsJoinedBetween(queueIds, start, end);
  return {
    ...buildMetricsReport(visits, { timezone, from, to, groupBy, queueId: query.queueId ?? null }),
    generatedAt: now.toISOString(),
    today: todayIn(timezone, now.getTime()),
    queues: queues.map((queue) => ({ id: queue.id, name: queue.name }))
  };
}

export type AdminMetricsReport = Awaited<ReturnType<typeof getMetricsReport>>;
