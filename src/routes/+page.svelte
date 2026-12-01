<script lang="ts">
  import { resolve } from '$app/paths';

  let { data } = $props();

  const steps = [
    { title: 'Join the line', example: 'Ticket A–028', icon: 'join' },
    { title: 'Wait anywhere', example: '4th in line', icon: 'wait' },
    { title: 'Get called', example: 'Your turn', icon: 'called' }
  ] as const;
</script>

<svelte:head>
  <title>LineFlow | Less waiting. More living.</title>
  <meta name="description" content="Join the line from your phone, wait anywhere, and come back when it’s your turn." />
</svelte:head>

<!-- Fills the space below the navigation and centres the hero + process vertically. -->
<div class="flex min-h-[calc(100svh-15rem)] flex-col justify-center sm:min-h-[calc(100svh-13rem)]">
<section class="mx-auto max-w-2xl text-center" aria-labelledby="hero-heading">
  <h1 id="hero-heading" class="text-4xl font-medium tracking-tight sm:text-5xl">Less waiting.<br class="sm:hidden" /> More living.</h1>
  <p class="mx-auto mt-5 max-w-lg text-lg text-muted">
    Join the line from your phone, wait wherever you like, and come back when it’s your turn.
  </p>
  <div class="mt-8 flex flex-wrap items-center justify-center gap-5">
    {#if data.user}
      <a href={resolve('/home')} class="inline-flex min-h-11 items-center rounded-control bg-action px-5 font-medium text-white">Go to my dashboard</a>
    {:else}
      <a href={resolve('/join')} class="inline-flex min-h-11 items-center rounded-control bg-action px-5 font-medium text-white">Join a queue</a>
      <a href={resolve('/business')} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">For business</a>
    {/if}
  </div>
</section>

<section class="mx-auto mt-14 w-full max-w-4xl sm:mt-20" aria-label="How LineFlow works">
  <ol class="process relative mx-auto grid w-fit gap-8 md:w-full md:grid-cols-3 md:gap-6">
    <!-- Desktop: one horizontal line across the nodes. Mobile: each step draws its own segment (see .step::after). -->
    <span aria-hidden="true" class="track"><span class="fill"></span></span>

    {#each steps as step, index (step.title)}
      <li class="step relative flex gap-5 md:flex-col md:items-center md:text-center" style={`--i: ${index}`}>
        <span class={['node relative z-10 grid size-12 shrink-0 place-content-center rounded-full border-2', index === 2 ? 'border-action bg-action text-white' : 'border-action bg-canvas text-action']} style={`--delay: ${index * 0.9}s`}>
          {#if step.icon === 'join'}
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 20h2M20 14v2" />
            </svg>
          {:else if step.icon === 'wait'}
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" />
            </svg>
          {:else}
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          {/if}
        </span>
        <div class="pt-2.5 md:mt-4 md:pt-0">
          <h2 class="text-lg font-medium">{step.title}</h2>
          <p class={['mt-2 inline-flex rounded-full border px-3 py-1 text-sm tabular-nums', index === 2 ? 'border-action bg-action text-white' : 'border-line bg-white']}>
            {step.example}
          </p>
        </div>
      </li>
    {/each}
  </ol>
</section>
</div>

<style>
  /*
   * Mobile: a vertical segment from the bottom of each node to the top of the next one
   * (48px node, 2rem gap), so the line always stops exactly at the last circle.
   */
  .track { display: none; }
  .step:not(:last-child)::after {
    content: '';
    position: absolute;
    left: 23px;
    top: 48px;
    height: calc(100% - 48px + 2rem);
    width: 2px;
    background: var(--color-action);
    transform-origin: top;
    animation: flow-y 0.8s ease-out calc(var(--i) * 0.8s) both;
  }

  /* Desktop: one horizontal line between the first and last node centres. */
  @media (min-width: 768px) {
    .step::after { display: none; }
    .track {
      display: block;
      position: absolute;
      left: calc(100% / 6);
      right: calc(100% / 6);
      top: 23px;
      height: 2px;
      background: var(--color-line);
      overflow: hidden;
    }
    .fill {
      position: absolute;
      inset: 0;
      background: var(--color-action);
      transform-origin: left;
      animation: flow-x 2.4s ease-out both;
    }
  }

  .node { animation: pop 0.4s ease-out var(--delay) both; }

  @keyframes flow-x { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes flow-y { from { transform: scaleY(0); } to { transform: scaleY(1); } }
  @keyframes pop { from { transform: scale(0.85); opacity: 0.4; } to { transform: scale(1); opacity: 1; } }

  @media (prefers-reduced-motion: reduce) {
    .fill, .node, .step::after { animation: none; }
  }
</style>
