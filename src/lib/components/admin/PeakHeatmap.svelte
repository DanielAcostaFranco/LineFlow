<script lang="ts">
  import { hourLabel, WEEKDAYS } from '#lib/metrics-report.ts';

  /**
   * Customers by weekday × hour of joining. One hue, light → dark (more customers = darker).
   * Shows only the hours that had customers (at least 8am–6pm), so the grid stays readable.
   */
  let { peak }: { peak: number[][] } = $props();

  const STEPS = [0, 18, 36, 56, 78, 100];
  let max = $derived(Math.max(0, ...peak.flat()));
  let hours = $derived.by(() => {
    const used = Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => peak.some((row) => row[hour] > 0));
    const first = Math.min(8, ...used);
    const last = Math.max(17, ...used);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });
  let hovered = $state<{ weekday: number; hour: number } | null>(null);

  function level(count: number) {
    if (count <= 0 || max <= 0) return 0;
    return Math.min(STEPS.length - 1, Math.max(1, Math.ceil((count / max) * (STEPS.length - 1))));
  }
  const fill = (step: number) => step === 0 ? 'var(--color-white, #fff)' : `color-mix(in oklab, var(--color-action) ${STEPS[step]}%, white)`;
  const cellLabel = (weekday: number, hour: number, count: number) =>
    `${WEEKDAYS[weekday]} ${hourLabel(hour)}–${hourLabel((hour + 1) % 24)}: ${count} ${count === 1 ? 'customer' : 'customers'}`;
</script>

<div class="overflow-x-auto">
  <div class="grid min-w-[30rem] gap-[2px]" style="grid-template-columns: 2.5rem repeat({hours.length}, minmax(0, 1fr))" role="grid" aria-label="Customers by day of week and hour">
    <div role="row" class="contents">
      <div role="columnheader"></div>
      {#each hours as hour (hour)}
        <div role="columnheader" class="pb-1 text-center text-[10px] text-muted">{hour % 2 === 0 ? hourLabel(hour) : ''}</div>
      {/each}
    </div>
    {#each peak as row, weekday (weekday)}
      <div role="row" class="contents">
        <div role="rowheader" class="flex items-center text-xs text-muted">{WEEKDAYS[weekday].slice(0, 3)}</div>
        {#each hours as hour (hour)}
          {@const count = row[hour]}
          <div role="gridcell" tabindex="-1" aria-label={cellLabel(weekday, hour, count)} title={cellLabel(weekday, hour, count)}
            class="h-7 rounded-[3px] {level(count) === 0 ? 'border border-line' : ''} {hovered && hovered.weekday === weekday && hovered.hour === hour ? 'ring-2 ring-ink ring-offset-1' : ''}"
            style="background: {fill(level(count))}"
            onpointerenter={() => (hovered = { weekday, hour })} onpointerleave={() => (hovered = null)}></div>
        {/each}
      </div>
    {/each}
  </div>
</div>
<div class="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
  <p aria-live="polite" class="min-h-4 text-ink">
    {#if hovered}{cellLabel(hovered.weekday, hovered.hour, peak[hovered.weekday][hovered.hour])}{/if}
  </p>
  <div class="flex items-center gap-1.5" aria-hidden="true">
    <span>Fewer</span>
    {#each STEPS as _, step (step)}
      <span class="h-3 w-5 rounded-[2px] {step === 0 ? 'border border-line' : ''}" style="background: {fill(step)}"></span>
    {/each}
    <span>More</span>
  </div>
</div>
