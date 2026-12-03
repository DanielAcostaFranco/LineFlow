<script lang="ts">
  import type { HostQueue } from '#lib/mock-host.svelte.ts';
  import { resolve } from '$app/paths';
  import StatusBadge from './StatusBadge.svelte';
  /**
   * `href` overrides where "Manage queue" goes (the demo uses /demo/host/queues/…). `showCode` hides internal ids.
   * `editHref` / `ondelete` add quick edit and delete icons (admins only).
   */
  let { queue, href, showCode = true, editHref, ondelete }: {
    queue: HostQueue; href?: string; showCode?: boolean; editHref?: string; ondelete?: () => void;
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
    <StatusBadge label={labels[queue.status]} />
  </header>
  <p class="mt-4 text-sm"><strong class="text-2xl font-medium tabular-nums">{queue.waitingCount}</strong> / {queue.capacity} waiting</p>
  <div class="mt-2 h-2 rounded-full bg-sage" role="presentation"><div class="h-2 rounded-full bg-action" style={`width:${percent}%`}></div></div>
  <p class="mt-2 text-sm text-muted">{queue.servingCount} being served</p>
  <div class="mt-auto flex items-center justify-between gap-2 pt-4">
    <a href={href ?? resolve('/host/queues/[id]', { id: queue.id })} aria-label={'Manage queue ' + queue.name}
      class="inline-flex min-h-11 items-center rounded-control border border-line bg-white px-4 font-medium text-ink">Manage queue</a>
    {#if editHref || ondelete}
      <div class="flex items-center gap-1">
        {#if editHref}
          <a href={editHref} class={iconButton} aria-label={'Edit ' + queue.name} title="Edit">
            <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </a>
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
