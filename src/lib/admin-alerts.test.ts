import { describe, expect, it } from 'vitest';
import { queueAlerts } from './admin-alerts';

describe('admin queue attention indicators', () => {
  const queue = { status: 'open' as const, capacity: 10, waitingCount: 6, calledCount: 2, hostIds: ['host'] };

  it('flags an open queue at 80% capacity using waiting and called tickets', () => {
    expect(queueAlerts(queue, null)).toContain('Near capacity');
    expect(queueAlerts({ ...queue, waitingCount: 5 }, null)).not.toContain('Near capacity');
  });

  it('flags an unassigned queue with people waiting and a wait of 30 minutes', () => {
    expect(queueAlerts({ ...queue, hostIds: [] }, 30)).toContain('No hosts assigned');
    expect(queueAlerts(queue, 30)).toContain('Waiting 30+ min');
    expect(queueAlerts({ ...queue, hostIds: [], waitingCount: 0 }, 29)).toEqual([]);
  });

  it('does not flag capacity or staffing on closed queues', () => {
    expect(queueAlerts({ ...queue, status: 'closed', hostIds: [] }, null)).toEqual([]);
  });
});
