<script lang="ts">
  import Logo from '#lib/components/Logo.svelte';
  import Button from '#lib/components/Button.svelte';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import QueueTicket from '#lib/components/QueueTicket.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { queue, ticketViews, ticketsByStatus } from '#lib/fixtures.ts';
  import type { QueueTicket as Ticket, TicketView } from '#lib/queue.ts';

  let previewState = $state<TicketView['state']>('success');
  let view = $derived(ticketViews[previewState]);
  let ticketStatus = $state<Ticket['status']>('waiting');
  let code = $state(queue.id);
  let previewHeading: HTMLHeadingElement;
  let feedback = $state('');
  let dialog: ConfirmDialog;

  function findTicket() {
    feedback = code.trim().toUpperCase() === queue.id ? '' : 'Use CAMPUS to preview a ticket.';
    previewState = feedback ? 'error' : 'success';
    ticketStatus = 'waiting';
  }
</script>
<svelte:head><title>Component preview | LineFlow</title></svelte:head>
<h1 bind:this={previewHeading} tabindex="-1" class="text-3xl font-medium tracking-tight">Component preview</h1>
<section aria-labelledby="logo-options" class="mt-8">
  <h2 id="logo-options" class="text-xl font-medium">Logo directions</h2>
  <p class="mt-2 text-sm text-muted">The header uses the L-path with a dot. The others are alternatives.</p>
  <div class="mt-4 grid gap-4 lg:grid-cols-3">
    {#each [{ mark: 'dot', title: '00 · L-path (current)', detail: 'An L that ends in a dot: the line reaching your turn.' }, { mark: 'line', title: '01 · Simple line', detail: 'A clean L. Familiar and understated.' }, { mark: 'flow', title: '02 · Forward flow', detail: 'Parallel lines moving together.' }, { mark: 'monogram', title: '03 · LF monogram', detail: 'Both initials in one compact mark.' }] as option}
      <article class="rounded-control border border-line bg-white p-5">
        <div class="flex min-h-24 items-center"><Logo size={40} mark={option.mark as 'dot' | 'line' | 'flow' | 'monogram'} /></div>
        <h3 class="mt-4 text-sm font-medium">{option.title}</h3>
        <p class="mt-1 text-sm text-muted">{option.detail}</p>
        <div class="mt-5 flex items-center gap-3 border-t border-line pt-4" aria-label="Icon sizes">
          <Logo size={24} wordmark={false} mark={option.mark as 'dot' | 'line' | 'flow' | 'monogram'} />
          <Logo size={32} wordmark={false} mark={option.mark as 'dot' | 'line' | 'flow' | 'monogram'} />
          <Logo size={44} wordmark={false} mark={option.mark as 'dot' | 'line' | 'flow' | 'monogram'} />
        </div>
      </article>
    {/each}
  </div>
</section>
<div class="mt-6 grid items-start gap-6 md:grid-cols-2">
  <section class="space-y-5 rounded-control border border-line bg-white p-5">
    <form onsubmit={(event) => { event.preventDefault(); findTicket(); }}>
      <TextField id="code" label="Sample queue code" bind:value={code} error={feedback} aria-describedby="code-hint" />
      <p id="code-hint" class="mt-2 text-sm text-muted">Use CAMPUS for the sample queue.</p>
      <Button type="submit" class="mt-3" loading={previewState === 'loading'} loadingLabel="Finding ticket…">Find sample ticket</Button>
    </form>
    <label class="block text-sm font-medium">Preview state
      <select bind:value={previewState} onchange={() => feedback = ''} class="mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3">
        <option value="success">Success</option><option value="loading">Loading</option>
        <option value="empty">Empty</option><option value="error">Error</option>
      </select>
    </label>
    <label class="block text-sm font-medium">Ticket status
      <select bind:value={ticketStatus} disabled={previewState !== 'success'}
        class="mt-2 block min-h-11 w-full rounded-control border border-muted bg-white px-3 disabled:opacity-50">
        <option value="waiting">Waiting</option>
        <option value="called">Called</option>
        <option value="completed">Completed</option>
        <option value="skipped">Skipped</option>
        <option value="left">Left</option>
      </select>
    </label>
  </section>
  <section aria-label="Ticket preview" class="space-y-4">
    <div aria-live="polite">
      {#if view.state === 'success'}
        <QueueTicket queue={view.queue} ticket={ticketsByStatus[ticketStatus]} />
      {:else}
        <p class="rounded-control border border-line bg-white p-6">
          {view.state === 'error' ? view.message : view.state === 'loading' ? 'Loading ticket…' : 'No active ticket.'}
        </p>
      {/if}
    </div>
    {#if previewState === 'success' && ticketStatus === 'waiting'}
      <Button variant="secondary" onclick={() => dialog.open()}>Leave sample queue</Button>
    {:else if previewState === 'error'}
      <Button variant="secondary" onclick={() => { code = queue.id; findTicket(); }}>Retry sample queue</Button>
    {/if}
  </section>
</div>
<ConfirmDialog bind:this={dialog} title="Leave the queue?" message="Leaving gives up your place in this sample queue."
  confirmLabel="Leave queue" onconfirm={() => { previewState = 'empty'; previewHeading.focus(); }} />
