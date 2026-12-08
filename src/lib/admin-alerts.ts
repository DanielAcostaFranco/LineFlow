import type { AdminQueue } from './client/admin-api';

export function queueAlerts(queue: Pick<AdminQueue, 'status' | 'capacity' | 'waitingCount' | 'calledCount' | 'hostIds'>, waitMinutes: number | null): string[] {
  if (queue.status === 'closed') return [];
  const alerts: string[] = [];
  if (queue.waitingCount > 0 && queue.hostIds.length === 0) alerts.push('No hosts assigned');
  if (queue.status === 'open' && queue.capacity > 0 && (queue.waitingCount + queue.calledCount) / queue.capacity >= 0.8) alerts.push('Near capacity');
  if (queue.waitingCount > 0 && waitMinutes !== null && waitMinutes >= 30) alerts.push('Waiting 30+ min');
  return alerts;
}
