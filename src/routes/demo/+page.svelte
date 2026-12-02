<script lang="ts">
  import { resolve } from '$app/paths';

  // Screens built so far. They run on sample data until they're connected to the API.
  const demos = [
    { title: 'Join a queue', detail: 'Codes: CAMPUS, FULL, PAUSED, CLOSED, ERROR', href: resolve('/demo/join') },
    { title: 'Guest join + captcha', detail: 'Name, captcha, leave the line', href: resolve('/demo/guest-join') },
    { title: 'Host dashboard', detail: 'Queues, waiting counts, new queue', href: resolve('/demo/host') },
    { title: 'Manage a queue', detail: 'Call next, pause, settings', href: resolve('/demo/host/queues/[id]', { id: 'CAMPUS' }) },
    { title: 'Components', detail: 'Tickets, buttons, states', href: resolve('/preview') }
  ];
</script>

<svelte:head><title>Demo | LineFlow</title></svelte:head>

<section class="mx-auto max-w-2xl">
  <h1 class="text-3xl font-medium tracking-tight">Your place in line. Your time back.</h1>
  <p class="mt-2 text-muted">Try the complete journey with sample data.</p>

  <div class="mt-6 flex flex-wrap gap-3">
    <a href="/demo/login" class="inline-flex min-h-11 items-center rounded-control bg-action px-4 font-medium text-white">Join a queue</a>
    <a href="/demo/login?role=host" class="inline-flex min-h-11 items-center rounded-control border border-line bg-white px-4">I’m a host</a>
  </div>
  <ul class="mt-8 divide-y divide-line overflow-hidden rounded-control border border-line bg-white">
    {#each demos as demo (demo.title)}
      <li>
        <a href={demo.href} class="group flex items-center justify-between gap-4 p-5 hover:bg-sage focus-visible:bg-sage">
          <span class="min-w-0">
            <span class="block font-medium">{demo.title}</span>
            <span class="mt-0.5 block text-sm text-muted">{demo.detail}</span>
          </span>
          <span class="flex shrink-0 items-center gap-3">
            <span aria-hidden="true" class="text-muted transition-transform group-hover:translate-x-0.5">→</span>
          </span>
        </a>
      </li>
    {/each}
  </ul>
</section>
