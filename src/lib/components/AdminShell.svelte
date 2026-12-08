<script lang="ts">
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';

  /** Admin workspace frame: sidebar on desktop, compact top bar on mobile. Each link is its own page. */
  let { organizationName, staffName, children }: { organizationName: string; staffName: string; children: Snippet } = $props();
  const links = [
    { href: resolve('/admin'), label: 'Overview' },
    { href: resolve('/admin/metrics'), label: 'Metrics' },
    { href: resolve('/admin/queues'), label: 'Queues' },
    { href: resolve('/admin/team'), label: 'Team' },
    { href: resolve('/admin/ratings'), label: 'Ratings' },
    { href: resolve('/admin/settings'), label: 'Settings' }
  ];
  let current = $derived(links.find((link) => link.href === page.url.pathname));
</script>

<div class="overflow-hidden rounded-control border border-line bg-canvas md:grid md:min-h-[38rem] md:grid-cols-[11rem_1fr]">
  <nav aria-label="Admin" class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-3 md:flex-col md:items-stretch md:justify-start md:gap-8 md:border-r md:border-b-0 md:py-6">
    <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Admin</p>
    <ul class="flex flex-wrap gap-1 md:flex-col">
      {#each links as link (link.href)}
        <li>
          <a href={link.href} aria-current={current === link ? 'page' : undefined}
            class="inline-flex min-h-11 items-center rounded-control px-3 text-sm md:w-full {current === link ? 'bg-sage font-medium text-ink' : 'text-muted hover:bg-sage hover:text-ink'}">{link.label}</a>
        </li>
      {/each}
    </ul>
    <p class="hidden text-xs text-muted md:mt-auto md:block">Signed in as <strong class="text-ink">{staffName}</strong><br />{organizationName}</p>
  </nav>
  <div class="min-w-0">
    <div class="flex justify-between gap-3 border-b border-line px-5 py-3 text-xs text-muted md:px-7">
      <span class="truncate">{organizationName} / Admin{current && current.label !== 'Overview' ? ` / ${current.label}` : ''}</span><span>Admin</span>
    </div>
    <div class="space-y-10 p-5 md:p-7">{@render children()}</div>
  </div>
</div>
