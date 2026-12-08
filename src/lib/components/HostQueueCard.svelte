<script lang="ts">
  import type { HostQueue } from '#lib/mock-host.svelte.ts';
  import { resolve } from '$app/paths';
  import StatusBadge from './StatusBadge.svelte';
  import { roundMinutes } from '#lib/service-timing.ts';
  /**
   * `href` overrides where "Manage queue" goes (the demo uses /demo/host/queues/…). `showCode` hides internal ids.
   * `editHref` / `ondelete` add quick edit and delete icons (admins only).
   */
  let { queue, href, showCode = true, editHref, onedit, ondelete, ontoggle, toggling = false }: {
    queue: HostQueue; href?: string; showCode?: boolean; editHref?: string; onedit?: () => void; ondelete?: () => void;
    /** Start (paused → open) or pause (open → paused) right from the card. */
    ontoggle?: () => void; toggling?: boolean;
  } = $props();
  const iconButton = 'inline-flex size-11 items-center justify-center rounded-control text-muted transition-colors hover:bg-sage hover:text-ink';
  const labels = { open: 'Open', paused: 'Paused', closed: 'Closed' };
  let percent = $derived(Math.min(100, Math.round((queue.waitingCount / queue.capacity) * 100)));
</script>

<article aria-labelledby={'queue-' + queue.id} class="flex flex-col rounded-control border border-line bg-white p-5">
  <header class="flex flex-wrap items-start justify-between gap-2">
    <div>
      <h3 id={'queue-' + queue.id} class="font-medium">{queue.name}</h3>
      {#if showCode}<p class="text-sm text-muted">Code {queue.id}</p>{/if}
    </div>
    <div class="flex items-center gap-1">
      {#if ontoggle && queue.status !== 'closed'}
        <button type="button" onclick={ontoggle} disabled={toggling} class={iconButton + ' disabled:opacity-50'}
          aria-label={(queue.status === 'open' ? 'Pause ' : 'Start ') + queue.name} title={queue.status === 'open' ? 'Pause' : 'Start'}>
          {#if queue.status === 'open'}
            <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          {:else}
            <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
          {/if}
        </button>
      {/if}
      <StatusBadge label={labels[queue.status]} />
    </div>
  </header>
  <p class="mt-4 text-sm"><strong class="text-2xl font-medium tabular-nums">{queue.waitingCount}</strong> / {queue.capacity} waiting</p>
  <div class="mt-2 h-2 rounded-full bg-sage" role="presentation"><div class="h-2 rounded-full bg-action" style={`width:${percent}%`}></div></div>
  <p class="mt-2 text-sm text-muted">{queue.servingCount} being served</p>
  <p class="mt-1 text-sm text-muted">Estimated service: {roundMinutes(queue.avgServiceMinutes)} min</p>
  <div class="mt-auto flex items-center justify-between gap-2 pt-4">
    <a href={href ?? resolve('/host/queues/[id]', { id: queue.id })} aria-label={'Manage queue ' + queue.name}
      class="inline-flex min-h-11 items-center rounded-control border border-line bg-white px-4 font-medium text-ink">Manage queue</a>
    {#if editHref || onedit || ondelete}
      <div class="flex items-center gap-1">
        {#snippet pencil()}
          <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        {/snippet}
        {#if onedit}
          <button type="button" onclick={onedit} class={iconButton} aria-label={'Edit ' + queue.name} title="Edit">{@render pencil()}</button>
        {:else if editHref}
          <a href={editHref} class={iconButton} aria-label={'Edit ' + queue.name} title="Edit">{@render pencil()}</a>
        {/if}
        {#if ondelete}
          <button type="button" onclick={ondelete} class={iconButton + ' hover:text-red-800'} aria-label={'Delete ' + queue.name} title="Delete">
            <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" />
            </svg>
          </button>
        {/if}
      </div>
    {/if}
  </div>
</article>
