<script lang="ts">
  import { resolve } from '$app/paths';
  import StatusBadge from '#lib/components/StatusBadge.svelte';

  let { data } = $props();
  const statusLabels = { open: 'Open', paused: 'Paused', closed: 'Closed' };
</script>

<svelte:head><title>{data.business ? `${data.business.organization.name} | LineFlow` : 'Join a line | LineFlow'}</title></svelte:head>

<section class="mx-auto max-w-md">
  {#if data.business}
    <div class="flex items-center gap-3">
      {#if data.business.organization.logo}
        <img src={data.business.organization.logo} alt="" class="size-12 rounded-control border border-line object-cover" />
      {/if}
      <div>
        <h1 class="text-3xl font-medium tracking-tight">{data.business.organization.name}</h1>
        <p class="text-sm text-muted">Choose a line to join.</p>
      </div>
    </div>

    {#if data.business.queues.length === 0}
      <p class="mt-6 rounded-control border border-line bg-white p-5">There are no open lines right now. Check back later.</p>
    {:else}
      <ul class="mt-6 space-y-3">
        {#each data.business.queues as queue (queue.id)}
          <li>
            <a href={resolve('/join/[queueId]', { queueId: queue.id })}
              class="flex items-center justify-between gap-3 rounded-control border border-line bg-white p-5 hover:border-action">
              <span>
                <span class="block font-medium">{queue.name}</span>
                <span class="mt-0.5 block text-sm text-muted">
                  {queue.status === 'open' ? `${queue.waitingCount} waiting` : 'Not taking new people right now'}
                </span>
              </span>
              <StatusBadge label={statusLabels[queue.status]} />
            </a>
          </li>
        {/each}
      </ul>
    {/if}
    <a href={resolve('/join')} class="mt-6 inline-flex min-h-11 items-center text-sm underline underline-offset-4">Use a different code</a>
  {:else}
    <h1 class="text-3xl font-medium tracking-tight">Join a line</h1>
    <p class="mt-2 text-muted">Enter the code the business gave you, or scan their QR code.</p>
    <form method="GET" class="mt-6 space-y-4">
      <div>
        <label for="code" class="block text-sm font-medium">Organization code</label>
        <input id="code" name="code" value={data.code} autocomplete="off" autocapitalize="characters" spellcheck="false"
          placeholder="e.g. YVYS7W" required maxlength="12" aria-invalid={data.problem ? true : undefined}
          aria-describedby={data.problem ? 'code-error' : undefined}
          class={['mt-2 block min-h-11 w-full rounded-control border bg-white px-3 py-2 text-lg tracking-widest uppercase', data.problem ? 'border-red-700' : 'border-muted']} />
        {#if data.problem}<p id="code-error" class="mt-1 text-sm text-red-800">{data.problem}</p>{/if}
      </div>
      <button type="submit" class="inline-flex min-h-11 w-full items-center justify-center rounded-control bg-action px-4 font-medium text-white">Find lines</button>
    </form>
  {/if}
</section>
