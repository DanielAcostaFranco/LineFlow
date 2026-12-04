<script lang="ts">
  import type { Snippet } from 'svelte';
  /** Admin workspace frame from the design mockups: sidebar on desktop, compact top bar on mobile. */
  let { organizationName, staffName, children }: { organizationName: string; staffName: string; children: Snippet } = $props();
  const links = [
    { href: '#overview', label: 'Overview' },
    { href: '#team', label: 'Team' },
    { href: '#queues', label: 'Queues' },
    { href: '#ratings', label: 'Ratings' }
  ];
</script>

<div class="overflow-hidden rounded-control border border-line bg-canvas md:grid md:min-h-[38rem] md:grid-cols-[11rem_1fr]">
  <nav aria-label="Admin" class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-3 md:flex-col md:items-stretch md:justify-start md:gap-8 md:border-r md:border-b-0 md:py-6">
    <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Admin</p>
    <ul class="flex flex-wrap gap-1 md:flex-col">
      {#each links as link (link.href)}
        <li><a href={link.href} class="inline-flex min-h-11 items-center rounded-control px-3 text-sm text-muted hover:bg-sage hover:text-ink md:w-full">{link.label}</a></li>
      {/each}
    </ul>
    <p class="hidden text-xs text-muted md:mt-auto md:block">Signed in as <strong class="text-ink">{staffName}</strong><br />{organizationName}</p>
  </nav>
  <div class="min-w-0">
    <div class="flex justify-between gap-3 border-b border-line px-5 py-3 text-xs text-muted md:px-7">
      <span class="truncate">{organizationName} / Admin</span><span>Admin</span>
    </div>
    <div class="space-y-10 p-5 md:p-7">{@render children()}</div>
  </div>
</div>
