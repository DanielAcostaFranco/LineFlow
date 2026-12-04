<script lang="ts">
  import { resolve } from '$app/paths';

  /** Every queue's customer ratings side by side, so admins can compare services. */
  type Row = { id: string; name: string; status: string; average: number | null; count: number; weekAverage: number | null; weekCount: number };
  let { ratings }: { ratings: Row[] } = $props();

  let rated = $derived(ratings.filter((r) => r.count > 0));
  let total = $derived(rated.reduce((sum, r) => sum + r.count, 0));
  let overall = $derived(total ? Math.round((rated.reduce((sum, r) => sum + (r.average ?? 0) * r.count, 0) / total) * 10) / 10 : null);
</script>

{#snippet score(average: number | null, count: number)}
  {#if average === null}<span class="text-muted">—</span>
  {:else}<span class="font-medium tabular-nums">{average}<span class="text-action" aria-hidden="true"> ★</span></span>
    <span class="text-xs text-muted tabular-nums">({count})</span>{/if}
{/snippet}

<section id="ratings" aria-labelledby="ratings-heading" class="scroll-mt-4">
  <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Feedback</p>
  <h2 id="ratings-heading" class="mt-1 text-2xl font-medium tracking-tight">Customer ratings</h2>
  <p class="mt-1 text-sm text-muted">
    {#if overall === null}No ratings yet. Customers can rate their visit after it’s completed.
    {:else}{overall} ★ across all queues · {total} {total === 1 ? 'rating' : 'ratings'}{/if}
  </p>

  {#if ratings.length}
    <div class="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
      <table class="w-full text-left text-sm">
        <thead class="border-b border-line text-xs text-muted">
          <tr>
            <th scope="col" class="px-4 py-3 font-medium">Queue</th>
            <th scope="col" class="px-4 py-3 font-medium">Last 7 days</th>
            <th scope="col" class="px-4 py-3 font-medium">All time</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          {#each ratings as r (r.id)}
            <tr>
              <th scope="row" class="px-4 py-3 font-medium">{r.name}{#if r.status === 'closed'}<span class="ml-2 text-xs font-normal text-muted">Closed</span>{/if}</th>
              <td class="px-4 py-3">{@render score(r.weekAverage, r.weekCount)}</td>
              <td class="px-4 py-3">{@render score(r.average, r.count)}</td>
              <td class="px-4 py-3 text-right">
                {#if r.count}<a href={resolve('/host/queues/[id]/ratings', { id: r.id })} class="inline-flex min-h-11 items-center underline underline-offset-4">See ratings<span class="sr-only"> for {r.name}</span></a>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
