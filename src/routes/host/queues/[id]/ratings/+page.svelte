<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';

  let { data } = $props();
  let s = $derived(data.summary);

  /** Link to this page with some filters changed (page resets unless given). */
  function link(change: { range?: string; stars?: number | null; comments?: boolean; page?: number }) {
    const next = new URLSearchParams(page.url.search);
    const set = (key: string, value: string | null) => (value ? next.set(key, value) : next.delete(key));
    if ('range' in change) set('range', change.range === 'all' ? null : (change.range ?? null));
    if ('stars' in change) set('stars', change.stars ? String(change.stars) : null);
    if ('comments' in change) set('comments', change.comments ? '1' : null);
    set('page', change.page && change.page > 1 ? String(change.page) : null);
    const query = next.toString();
    return `${page.url.pathname}${query ? `?${query}` : ''}`;
  }

  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const chip = 'inline-flex min-h-11 items-center rounded-control border px-3 text-sm';
  const ranges = [['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['all', 'All time']] as const;
  let rangeLabel = $derived(ranges.find(([value]) => value === data.filters.range)?.[1] ?? 'All time');
</script>

<svelte:head><title>Ratings · {data.queue.name} | LineFlow</title></svelte:head>

<a href={resolve('/host/queues/[id]', { id: data.queue.id })} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">← Back to {data.queue.name}</a>
<h1 class="mt-2 text-3xl font-medium tracking-tight">Customer ratings</h1>
<p class="mt-1 text-muted">{data.queue.name}</p>

<nav aria-label="Period" class="mt-5 inline-flex flex-wrap rounded-control border border-line bg-white p-1">
  {#each ranges as [value, label] (value)}
    <a href={link({ range: value })} aria-current={data.filters.range === value ? 'true' : undefined}
      class={['inline-flex min-h-10 items-center rounded-control px-3 text-sm', data.filters.range === value ? 'bg-action text-white' : 'text-muted hover:bg-sage hover:text-ink']}>{label}</a>
  {/each}
</nav>

{#if s.count === 0}
  <p class="mt-6 rounded-control border border-line bg-white p-5 text-muted">
    {data.filters.range === 'all' ? 'No ratings yet. After you complete a service, the customer can rate it from 1 to 5 stars.' : `No ratings in this period (${rangeLabel.toLowerCase()}).`}
  </p>
{:else}
  <div class="mt-6 grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)] md:items-start">
    <section aria-labelledby="overview-heading" class="rounded-control border border-line bg-white p-5">
      <h2 id="overview-heading" class="sr-only">Overview</h2>
      <p class="text-4xl font-medium tabular-nums">{s.average}<span class="text-action" aria-hidden="true"> ★</span></p>
      <p class="text-sm text-muted">out of 5 · {s.count} {s.count === 1 ? 'rating' : 'ratings'}</p>
      <p class="text-xs text-muted">{rangeLabel}</p>
      <ul class="mt-4 space-y-1.5 text-sm">
        {#each [5, 4, 3, 2, 1] as stars (stars)}
          {@const n = s.byStars[stars - 1]}
          <li>
            <a href={link({ stars: data.filters.stars === stars ? null : stars })} aria-current={data.filters.stars === stars ? 'true' : undefined}
              class={['flex items-center gap-2 rounded-control px-1 py-1 hover:bg-sage', data.filters.stars === stars && 'bg-sage font-medium']}>
              <span class="w-6 tabular-nums">{stars}★</span>
              <span class="h-2 flex-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <span class="block h-full bg-action" style:width={`${(n / s.count) * 100}%`}></span>
              </span>
              <span class="w-8 text-right tabular-nums text-muted">{n}</span>
              <span class="sr-only">{n === 1 ? 'rating' : 'ratings'} with {stars} {stars === 1 ? 'star' : 'stars'}</span>
            </a>
          </li>
        {/each}
      </ul>
    </section>

    <section aria-labelledby="list-heading">
      <h2 id="list-heading" class="sr-only">Ratings</h2>
      <nav aria-label="Filters" class="flex flex-wrap gap-2">
        <a href={link({ stars: null })} class={[chip, !data.filters.stars ? 'border-action bg-action text-white' : 'border-line bg-white']}
          aria-current={!data.filters.stars ? 'true' : undefined}>All stars</a>
        {#each [5, 4, 3, 2, 1] as stars (stars)}
          <a href={link({ stars })} class={[chip, data.filters.stars === stars ? 'border-action bg-action text-white' : 'border-line bg-white']}
            aria-current={data.filters.stars === stars ? 'true' : undefined}>{stars}★</a>
        {/each}
        <a href={link({ comments: !data.filters.withComments })} aria-current={data.filters.withComments ? 'true' : undefined}
          class={[chip, data.filters.withComments ? 'border-action bg-action text-white' : 'border-line bg-white']}>With comments</a>
      </nav>

      <p class="mt-4 text-sm text-muted" role="status">
        {data.matchingCount} {data.matchingCount === 1 ? 'rating' : 'ratings'}{data.totalPages > 1 ? ` · page ${data.page} of ${data.totalPages}` : ''}
      </p>

      {#if data.items.length === 0}
        <p class="mt-3 rounded-control border border-line bg-white p-5 text-muted">No ratings match these filters.</p>
      {:else}
        <ul class="mt-3 divide-y divide-line rounded-control border border-line bg-white">
          {#each data.items as r (r.ratedAt + r.ticketCode)}
            <li class="p-4">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <span class="text-lg text-action" role="img" aria-label="{r.stars} out of 5 stars">{'★'.repeat(r.stars)}<span class="text-line">{'★'.repeat(5 - r.stars)}</span></span>
                <span class="text-sm text-muted"><span class="tabular-nums">{r.ticketCode}</span> · {dateFormat.format(new Date(r.ratedAt))}</span>
              </div>
              {#if r.comment}<p class="mt-2 break-words">“{r.comment}”</p>{:else}<p class="mt-2 text-sm text-muted">No comment.</p>{/if}
            </li>
          {/each}
        </ul>
      {/if}

      {#if data.totalPages > 1}
        <nav aria-label="Pages" class="mt-4 flex items-center justify-between gap-3">
          {#if data.page > 1}
            <a href={link({ page: data.page - 1 })} class="inline-flex min-h-11 items-center underline underline-offset-4">← Newer</a>
          {:else}<span></span>{/if}
          <span class="text-sm text-muted">Page {data.page} of {data.totalPages}</span>
          {#if data.page < data.totalPages}
            <a href={link({ page: data.page + 1 })} class="inline-flex min-h-11 items-center underline underline-offset-4">Older →</a>
          {:else}<span></span>{/if}
        </nav>
      {/if}
    </section>
  </div>
{/if}
