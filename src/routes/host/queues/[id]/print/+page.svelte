<script lang="ts">
  import { resolve } from '$app/paths';
  import Button from '#lib/components/Button.svelte';
  import Logo from '#lib/components/Logo.svelte';

  let { data } = $props();
</script>

<svelte:head><title>Print QR · {data.queueName} | LineFlow</title></svelte:head>

<div class="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
  <a href={resolve('/host/queues/[id]', { id: data.queueId })} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">← Back to the queue</a>
  <Button onclick={() => window.print()}>Print</Button>
</div>

<!-- The sign itself: what gets printed and placed at the counter. -->
<article class="mx-auto max-w-lg rounded-control border border-line bg-white p-10 text-center print:border-0 print:p-0">
  <p class="text-lg text-muted">{data.organizationName}</p>
  <h1 class="mt-1 text-4xl font-medium tracking-tight">{data.queueName}</h1>
  <p class="mt-6 text-2xl font-medium">Scan to join the line</p>
  <div class="mx-auto mt-6 w-72 max-w-full [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label="QR code to join {data.queueName}">
    {@html data.qr}
  </div>
  <p class="mt-6 text-muted">Wait from your phone. We’ll show your place in line and when it’s your turn.</p>
  {#if data.publicCode}
    <p class="mt-6 text-sm text-muted">No camera? Go to <strong class="text-ink">{new URL(data.url).host}/join</strong> and enter</p>
    <p class="mt-1 text-3xl font-medium tracking-[0.2em]">{data.publicCode}</p>
  {/if}
  <div class="mt-8 flex justify-center"><Logo size={28} /></div>
</article>
