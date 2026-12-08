import { businessDate, closingTimestamp } from '../service-timing';
import { assertAdmin, QueueError, type Actor, type Deps } from './queue-domain';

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
