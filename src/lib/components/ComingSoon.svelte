<script lang="ts">
  import { resolve } from '$app/paths';

  /** Placeholder for a real screen that isn't connected yet; points to its demo version. */
  let { title, demoHref }: { title: string; demoHref?: string } = $props();
</script>

<svelte:head><title>{title} | LineFlow</title></svelte:head>
<section class="mx-auto max-w-md text-center">
  <h1 class="text-3xl font-medium tracking-tight">{title}</h1>
  <p class="mt-3 text-muted">Coming soon.</p>
  <a href={demoHref ?? resolve('/demo')} class="mt-6 inline-flex min-h-11 items-center rounded-control border border-line bg-white px-4 font-medium">See the demo</a>
</section>
