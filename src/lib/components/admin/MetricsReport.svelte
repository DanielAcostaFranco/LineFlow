<script lang="ts">
  import { resolve } from '$app/paths';
  import BarChart from '#lib/components/admin/BarChart.svelte';
  import PeakHeatmap from '#lib/components/admin/PeakHeatmap.svelte';
  import { addDays, daysBetween, hourLabel, MAX_HOURLY_DAYS, WEEKDAYS, type MetricsGroupBy, type MetricsTotals } from '#lib/metrics-report.ts';
  import { roundMinutes } from '#lib/service-timing.ts';
  import type { AdminMetricsReport } from '#lib/server/admin-metrics.ts';

  let { report, problem = null }: { report: AdminMetricsReport; problem?: string | null } = $props();

  const GROUPS: { value: MetricsGroupBy; label: string }[] = [
    { value: 'hour', label: 'Hour' }, { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }
  ];

  let days = $derived(daysBetween(report.from, report.to) + 1);
  let presets = $derived([
    { label: 'Today', from: report.today, to: report.today, groupBy: 'hour' as const },
    { label: 'Last 7 days', from: addDays(report.today, -6), to: report.today, groupBy: 'day' as const },
    { label: 'Last 30 days', from: addDays(report.today, -29), to: report.today, groupBy: 'day' as const },
    { label: 'Last 12 weeks', from: addDays(report.today, -83), to: report.today, groupBy: 'week' as const },
    { label: 'Last 12 months', from: addDays(report.today, -364), to: report.today, groupBy: 'month' as const }
  ]);

  /** Link to this page with some filters changed (the queue filter is kept). */
  function href(change: { from?: string; to?: string; groupBy?: MetricsGroupBy }) {
    const params = new URLSearchParams({ from: change.from ?? report.from, to: change.to ?? report.to, groupBy: change.groupBy ?? report.groupBy });
    if (report.queueId) params.set('queueId', report.queueId);
    return `${resolve('/admin/metrics')}?${params}`;
  }

  const minutes = (value: number | null) => value === null ? '—' : `${roundMinutes(value)} min`;
  const percent = (part: number, whole: number) => whole ? `${Math.round((part / whole) * 100)}%` : '—';
  const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString([], { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  let rangeLabel = $derived(report.from === report.to ? dateLabel(report.from) : `${dateLabel(report.from)} – ${dateLabel(report.to)}`);
  let previousLabel = $derived(days === 1 ? 'the day before' : `the previous ${days} days`);

  /** "+12% vs …" for counts; "+3 min vs …" for minutes. Plain text, no good/bad color. */
  function change(current: number | null, previous: number | null, kind: 'count' | 'minutes') {
    if (current === null || previous === null) return null;
    if (kind === 'minutes') {
      const diff = roundMinutes(current) - roundMinutes(previous);
      return diff === 0 ? `Same as ${previousLabel}` : `${diff > 0 ? '+' : '−'}${Math.abs(diff)} min vs ${previousLabel}`;
    }
    if (previous === 0) return current === 0 ? `Same as ${previousLabel}` : `${previousLabel[0].toUpperCase()}${previousLabel.slice(1)} had none`;
    const pct = Math.round(((current - previous) / previous) * 100);
    return pct === 0 ? `Same as ${previousLabel}` : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% vs ${previousLabel}`;
  }

  function tiles(t: MetricsTotals, p: MetricsTotals) {
    return [
      { label: 'Customers', value: String(t.customers), note: change(t.customers, p.customers, 'count') },
      { label: 'Completed', value: String(t.completed), note: t.customers ? `${percent(t.completed, t.customers)} of customers` : null },
      { label: 'Average wait', value: minutes(t.averageWaitMinutes), note: change(t.averageWaitMinutes, p.averageWaitMinutes, 'minutes') },
      { label: 'Longest wait', value: minutes(t.longestWaitMinutes), note: null },
      { label: 'Average service', value: minutes(t.averageServiceMinutes), note: t.serviceSamples ? `${t.serviceSamples} timed ${t.serviceSamples === 1 ? 'visit' : 'visits'}` : 'No timed visits' },
      { label: 'No-shows', value: String(t.noShows), note: t.customers ? `${percent(t.noShows, t.customers)} of customers` : null }
    ];
  }

  let customerBars = $derived(report.buckets.map((b) => ({
    key: b.key, label: b.label, title: b.title, value: b.customers,
    detail: b.customers ? `${b.completed} completed · ${b.noShows} no-show${b.noShows === 1 ? '' : 's'}` : undefined
  })));
  let waitBars = $derived(report.buckets.map((b) => ({
    key: b.key, label: b.label, title: b.title,
    value: b.averageWaitMinutes === null ? null : roundMinutes(b.averageWaitMinutes),
    detail: b.waitSamples ? `${b.waitSamples} called · longest ${minutes(b.longestWaitMinutes)}` : undefined
  })));
  let groupWord = $derived({ hour: 'hour', day: 'day', week: 'week', month: 'month' }[report.groupBy]);
  let queueName = $derived(report.queues.find((q) => q.id === report.queueId)?.name ?? 'All queues');
</script>

<section aria-labelledby="metrics-heading" class="space-y-8">
  <header>
    <h1 id="metrics-heading" class="text-2xl font-medium tracking-tight">Metrics</h1>
    <p class="mt-1 text-sm text-muted">{queueName} · {rangeLabel} · {report.timezone}</p>
  </header>

  <!-- Filters: one row above the charts. Plain GET form, so the URL is shareable. -->
  <div class="space-y-3">
    <nav aria-label="Date range presets" class="flex flex-wrap gap-2">
      {#each presets as preset (preset.label)}
        {@const current = preset.from === report.from && preset.to === report.to}
        <a href={href(preset)} data-sveltekit-noscroll aria-current={current ? 'true' : undefined}
          class="inline-flex min-h-9 items-center rounded-full border px-3 text-sm {current ? 'border-action bg-action text-white' : 'border-line bg-white text-ink hover:bg-sage'}">{preset.label}</a>
      {/each}
    </nav>
    <form method="GET" action={resolve('/admin/metrics')} data-sveltekit-noscroll class="flex flex-wrap items-end gap-3 rounded-control border border-line bg-white p-3">
      <label class="text-xs text-muted">From
        <input type="date" name="from" value={report.from} max={report.today} required class="mt-1 block min-h-10 rounded-control border border-line px-2 text-sm text-ink" />
      </label>
      <label class="text-xs text-muted">To
        <input type="date" name="to" value={report.to} max={report.today} required class="mt-1 block min-h-10 rounded-control border border-line px-2 text-sm text-ink" />
      </label>
      <label class="text-xs text-muted">Group by
        <select name="groupBy" class="mt-1 block min-h-10 rounded-control border border-line bg-white px-2 text-sm text-ink">
          {#each GROUPS as group (group.value)}
            <option value={group.value} selected={group.value === report.groupBy} disabled={group.value === 'hour' && days > MAX_HOURLY_DAYS}>{group.label}</option>
          {/each}
        </select>
      </label>
      <label class="text-xs text-muted">Queue
        <select name="queueId" class="mt-1 block min-h-10 max-w-48 rounded-control border border-line bg-white px-2 text-sm text-ink">
          <option value="" selected={!report.queueId}>All queues</option>
          {#each report.queues as queue (queue.id)}
            <option value={queue.id} selected={queue.id === report.queueId}>{queue.name}</option>
          {/each}
        </select>
      </label>
      <button type="submit" class="min-h-10 rounded-control border border-action bg-action px-4 text-sm font-medium text-white">Apply</button>
    </form>
    {#if problem}<p role="alert" class="rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-800">{problem} Showing the last 7 days instead.</p>{/if}
  </div>

  <dl class="grid grid-cols-2 gap-3 lg:grid-cols-3">
    {#each tiles(report.totals, report.previous) as tile (tile.label)}
      <div class="rounded-xl border border-line bg-white p-4">
        <dt class="text-xs text-muted">{tile.label}</dt>
        <dd class="mt-2 text-2xl font-medium tabular-nums">{tile.value}</dd>
        {#if tile.note}<dd class="mt-1 text-xs text-muted">{tile.note}</dd>{/if}
      </div>
    {/each}
  </dl>

  {#if report.totals.customers === 0}
    <p class="rounded-control border border-line bg-white p-6 text-center text-sm text-muted">No customers joined {report.queueId ? 'this queue' : 'any queue'} in this range. Try a longer range.</p>
  {:else}
    <section aria-labelledby="customers-chart" class="rounded-control border border-line bg-white p-4 sm:p-5">
      <h2 id="customers-chart" class="text-base font-medium">Customers per {groupWord}</h2>
      <p class="mt-1 text-xs text-muted">Customers who joined in each {groupWord}. Hover a bar for details.</p>
      <div class="mt-4"><BarChart bars={customerBars} format={(v) => `${v} ${v === 1 ? 'customer' : 'customers'}`} label="Customers per {groupWord}" /></div>
    </section>

    <section aria-labelledby="wait-chart" class="rounded-control border border-line bg-white p-4 sm:p-5">
      <h2 id="wait-chart" class="text-base font-medium">Average wait per {groupWord}</h2>
      <p class="mt-1 text-xs text-muted">Minutes from joining to being called, for customers who joined in each {groupWord}.</p>
      <div class="mt-4"><BarChart bars={waitBars} format={(v) => `${v} min average wait`} label="Average wait in minutes per {groupWord}" /></div>
    </section>

    <section aria-labelledby="peak-chart" class="rounded-control border border-line bg-white p-4 sm:p-5">
      <h2 id="peak-chart" class="text-base font-medium">Peak times</h2>
      <p class="mt-1 text-xs text-muted">
        When customers join, by day of the week and hour.
        {#if report.busiest}Busiest: <strong class="text-ink">{WEEKDAYS[report.busiest.weekday]} {hourLabel(report.busiest.hour)}–{hourLabel((report.busiest.hour + 1) % 24)}</strong> ({report.busiest.customers} {report.busiest.customers === 1 ? 'customer' : 'customers'}).{/if}
      </p>
      <div class="mt-4"><PeakHeatmap peak={report.peak} /></div>
    </section>

    <details class="rounded-control border border-line bg-white p-4 sm:p-5">
      <summary class="cursor-pointer text-sm font-medium">Show the numbers as a table</summary>
      <div class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[36rem] text-left text-sm">
          <thead class="text-xs text-muted">
            <tr><th scope="col" class="py-2 pr-3 font-medium">{groupWord[0].toUpperCase()}{groupWord.slice(1)}</th><th scope="col" class="py-2 pr-3 text-right font-medium">Customers</th><th scope="col" class="py-2 pr-3 text-right font-medium">Completed</th><th scope="col" class="py-2 pr-3 text-right font-medium">No-shows</th><th scope="col" class="py-2 pr-3 text-right font-medium">Avg wait</th><th scope="col" class="py-2 text-right font-medium">Avg service</th></tr>
          </thead>
          <tbody class="tabular-nums">
            {#each report.buckets.filter((b) => b.customers > 0) as bucket (bucket.key)}
              <tr class="border-t border-line"><th scope="row" class="py-2 pr-3 font-normal">{bucket.title}</th><td class="py-2 pr-3 text-right">{bucket.customers}</td><td class="py-2 pr-3 text-right">{bucket.completed}</td><td class="py-2 pr-3 text-right">{bucket.noShows}</td><td class="py-2 pr-3 text-right">{minutes(bucket.averageWaitMinutes)}</td><td class="py-2 text-right">{minutes(bucket.averageServiceMinutes)}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  {/if}
  <p class="text-xs text-muted">Each customer counts in the {groupWord} they joined, in the business’s timezone ({report.timezone}). Deleted queues aren’t included.</p>
</section>
