<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, intro, children, footer }: {
    title: string;
    intro?: string;
    children: Snippet;
    footer?: Snippet;
  } = $props();
</script>

<section class="mx-auto max-w-md">
  <div class="rounded-control border border-line bg-white p-6 sm:p-8">
    <h1 class="text-3xl font-medium tracking-tight">{title}</h1>
    {#if intro}<p class="mt-3 text-muted">{intro}</p>{/if}
    {@render children()}
  </div>
  {#if footer}
    <div class="mt-5 space-y-2 text-sm">{@render footer()}</div>
  {/if}
</section>
