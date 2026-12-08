import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import OverviewMetrics from './OverviewMetrics.svelte';

describe('admin overview metrics', () => {
  it('renders operations metrics and actionable queue alerts', () => {
    const result = render(OverviewMetrics, { props: {
      metrics: {
        generatedAt: '2026-03-08T09:00:00.000Z', timezone: 'America/Denver', waiting: 8, called: 1,
        longestWaitMinutes: 45, averageWaitMinutes: 20, completedToday: 3, joinedToday: 4,
        noShowToday: 1, skippedToday: 0, leftToday: 0, queueWaitMinutes: { q: 45 },
        serviceSummaryComplete: true, averageServiceMinutes: 6.25, timedServiceCount: 4
      },
      queues: [{ id: 'q', name: 'Advising', status: 'open', visibility: 'public', capacity: 10,
        averageServiceMinutes: 5, estimatedServiceMinutes: 5, timezone: 'America/Boise', serviceSlots: 1, hostIds: [], waitingCount: 8, calledCount: 1,
        customerAccess: 'guest', allowedEmailDomains: [] }]
    } });
    expect(result.body).toContain('Completed today');
    expect(result.body).toContain('45 min');
    expect(result.body).toContain('Advising');
    expect(result.body).toContain('No hosts assigned');
    expect(result.body).toContain('Near capacity');
    expect(result.body).toContain('Average service time');
    expect(result.body).toContain('4 timed visits');
  });

  it('shows a retryable unavailable state rather than invented values', () => {
    const result = render(OverviewMetrics, { props: { metrics: null, queues: [] } });
    expect(result.body).toContain('Metrics are unavailable');
    expect(result.body).toContain('Refresh');
  });
});
