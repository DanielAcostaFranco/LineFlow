
<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import Button from '#lib/components/Button.svelte';
  import { queueAlerts } from '#lib/admin-alerts.ts';
  import type { AdminQueue } from '#lib/client/admin-api.ts';
  import type { getAdminMetrics } from '#lib/server/admin-metrics.ts';

  let { metrics, queues }: { metrics: Awaited<ReturnType<typeof getAdminMetrics>> | null; queues: AdminQueue[] } = $props();
  let refreshing = $state(false);
  let refreshError = $state('');
  const minutes = (value: number | null) => value === null ? '—' : `${Math.round(value)} min`;
  let alerts = $derived(queues.flatMap((queue) => {
    const messages = queueAlerts(queue, metrics?.queueWaitMinutes[queue.id] ?? null);
    return messages.length ? [{ id: queue.id, name: queue.name, messages }] : [];
  }));
  async function refresh() {
    refreshing = true;
    refreshError = '';
    try { await invalidateAll(); }
    catch { refreshError = 'Could not refresh the dashboard. Try again.'; }
    finally { refreshing = false; }
  }
</script>

<div class="mt-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2 class="text-lg font-medium">Operations overview</h2>
      {#if metrics}
        <p class="mt-1 text-xs text-muted">Updated {new Date(metrics.generatedAt).toLocaleString([], { timeZone: metrics.timezone, dateStyle: 'medium', timeStyle: 'short' })} · {metrics.timezone}</p>
      {/if}
    </div>
    <Button variant="secondary" onclick={refresh} loading={refreshing} loadingLabel="Refreshing…">Refresh</Button>
  </div>
  {#if refreshError}<p role="alert" class="mt-3 text-sm text-red-800">{refreshError}</p>{/if}
  {#if metrics}
    <dl class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {#each [['Waiting now', metrics.waiting], ['Longest current wait', minutes(metrics.longestWaitMinutes)], ['Completed today', metrics.completedToday], ['Average wait today', minutes(metrics.averageWaitMinutes)]] as [label, value] (label)}
        <div class="rounded-xl border border-line bg-white p-4">
          <dt class="text-xs text-muted">{label}</dt>
          <dd class="mt-2 text-2xl font-medium tabular-nums">{value}</dd>
        </div>
      {/each}
    </dl>
    <p class="mt-3 text-xs text-muted">Average wait is measured from joining to being called. A dash means no valid data yet. Today uses the organization’s timezone.</p>
    <dl class="mt-4 grid grid-cols-2 gap-3 rounded-control border border-line bg-sage p-4 sm:grid-cols-5">
      {#each [['Called now', metrics.called], ['Joined today', metrics.joinedToday], ['No-shows today', metrics.noShowToday], ['Skipped today', metrics.skippedToday], ['Left today', metrics.leftToday]] as [label, value] (label)}
        <div><dt class="text-xs text-muted">{label}</dt><dd class="mt-1 text-lg font-medium tabular-nums">{value}</dd></div>
      {/each}
    </dl>
    <div class="mt-4 rounded-control border border-line bg-white p-4">
      <h3 class="text-sm font-medium">Average service time</h3>
      <p class="mt-1 text-xl font-medium tabular-nums">{minutes(metrics.averageServiceMinutes)}</p>
      <p class="mt-1 text-xs text-muted">
        {#if !metrics.serviceSummaryComplete}
          Daily summaries are not available for every queue yet.
        {:else}
          {metrics.timedServiceCount} timed {metrics.timedServiceCount === 1 ? 'visit' : 'visits'} from today’s arrivals, using each queue’s timezone.
        {/if}
      </p>
    </div>
  {:else}
    <p role="status" class="mt-4 rounded-control border border-line bg-white p-4 text-sm">Metrics are unavailable. Refresh to try again.</p>
  {/if}
  {#if alerts.length}
    <div class="mt-4 rounded-control border border-amber-300 bg-amber-50 p-4">
      <h3 class="font-medium">Needs attention</h3>
      <ul class="mt-2 space-y-1 text-sm">
        {#each alerts as alert (alert.id)}
          <li><a href="#queues" class="font-medium underline underline-offset-2">{alert.name}</a>: {alert.messages.join(' · ')}</li>
        {/each}
      </ul>
      <p class="mt-2 text-xs text-muted">Near capacity means 80% or more of total capacity. Admins can also operate queues without assigned hosts.</p>
    </div>
  {/if}
</div>
