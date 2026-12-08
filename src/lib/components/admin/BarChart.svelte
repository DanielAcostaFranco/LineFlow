<script lang="ts">
  /**
   * One-series bar chart (SVG). Hover or focus a bar for its value; null values draw no bar.
   * The title outside names the series, so there's no legend.
   */
  type Bar = { key: string; label: string; title: string; value: number | null; detail?: string };
  let { bars, format, label }: { bars: Bar[]; format: (value: number) => string; label: string } = $props();

  const width = 720;
  const height = 220;
  const pad = { top: 12, right: 8, bottom: 28, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  let hovered = $state<number | null>(null);
  let max = $derived(Math.max(0, ...bars.map((bar) => bar.value ?? 0)));
  /** A "nice" top for the axis: 1, 2 or 5 × 10ⁿ steps, four gridlines. */
  let ticks = $derived.by(() => {
    if (max <= 0) return [0, 1];
    const rough = max / 4;
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? rough;
    const top = Math.ceil(max / step) * step;
    return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  });
  let top = $derived(ticks[ticks.length - 1] || 1);
  let slot = $derived(plotW / Math.max(1, bars.length));
  let barW = $derived(Math.max(2, Math.min(36, slot - 2)));
  /** Show at most ~12 x labels so they never collide. */
  let labelEvery = $derived(Math.max(1, Math.ceil(bars.length / 12)));
  const y = (value: number) => pad.top + plotH - (value / top) * plotH;
  const tickLabel = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(1);
  let active = $derived(hovered === null ? null : bars[hovered]);
  let activeX = $derived(hovered === null ? 0 : ((pad.left + slot * (hovered + 0.5)) / width) * 100);
</script>

<div class="relative">
  <svg viewBox="0 0 {width} {height}" class="h-auto w-full" role="img" aria-label={label}>
    {#each ticks as tick (tick)}
      <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} class="stroke-line" stroke-width="1" />
      <text x={pad.left - 6} y={y(tick)} dy="0.32em" text-anchor="end" class="fill-muted text-[11px] tabular-nums">{tickLabel(tick)}</text>
    {/each}
    {#each bars as bar, i (bar.key)}
      {@const x = pad.left + slot * i}
      {#if bar.value !== null && bar.value > 0}
        {@const h = Math.max(1, (bar.value / top) * plotH)}
        {@const r = Math.min(4, barW / 2, h)}
        <path
          d="M{x + (slot - barW) / 2},{pad.top + plotH} v{-(h - r)} q0,{-r} {r},{-r} h{barW - 2 * r} q{r},0 {r},{r} v{h - r} z"
          class={hovered === null || hovered === i ? 'fill-action' : 'fill-action/40'} />
      {/if}
      {#if i % labelEvery === 0}
        <text x={x + slot / 2} y={height - 8} text-anchor="middle" class="fill-muted text-[11px]">{bar.label}</text>
      {/if}
      <!-- Hit target: the whole column, taller and wider than the bar. -->
      <rect x={x} y={pad.top} width={slot} height={plotH} fill="transparent" role="presentation"
        onpointerenter={() => (hovered = i)} onpointerleave={() => (hovered = null)} />
    {/each}
    <line x1={pad.left} x2={width - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} class="stroke-muted" stroke-width="1" />
  </svg>
  {#if active}
    <div class="pointer-events-none absolute top-0 z-10 w-max max-w-56 -translate-x-1/2 rounded-control border border-line bg-white px-3 py-2 text-xs shadow-sm"
      style="left: clamp(4.5rem, {activeX}%, calc(100% - 4.5rem))">
      <p class="font-medium text-ink">{active.title}</p>
      <p class="mt-1 tabular-nums text-ink">{active.value === null ? 'No data' : format(active.value)}</p>
      {#if active.detail}<p class="mt-0.5 text-muted">{active.detail}</p>{/if}
    </div>
  {/if}
</div>
