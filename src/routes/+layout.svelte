<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { brandStyle } from '#lib/brand.ts';
  import Logo from '#lib/components/Logo.svelte';
  import Navigation from '#lib/components/Navigation.svelte';
  import VerifyEmailBanner from '#lib/components/VerifyEmailBanner.svelte';
  let { children, data } = $props();
  // Customer pages of a business (join and ticket) wear its colors and drop LineFlow's menu,
  // so they feel like the company's own app. They set `brand` in their load.
  let brand = $derived(page.data.brand as { color: string | null } | undefined);
  // Staff of a business see every page in its color; customer pages use the business they're joining.
  let style = $derived(brandStyle(brand ? brand.color : data.staffBrandColor));
</script>

<a href="#main" class="sr-only bg-white p-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50">Skip to content</a>
<div {style} class="flex min-h-dvh flex-col">
{#if !brand}<Navigation user={data.user} />{/if}
<main id="main" tabindex="-1" class={['mx-auto w-full max-w-5xl flex-1 px-5', brand ? 'py-8' : 'py-10 sm:py-16']}>
  <!-- Any signed-in user with an unverified email (customers, hosts, admins) sees this until they verify. -->
  {#if data.user && !data.user.emailVerified && !['/login', '/signup'].includes(page.url.pathname)}
    <div class="mx-auto max-w-2xl"><VerifyEmailBanner email={data.user.email} /></div>
  {:else if data.user?.emailVerified && page.url.searchParams.get('verified')}
    <p role="status" class="mx-auto mb-6 max-w-2xl rounded-control bg-sage p-3 text-sm">Email verified. You’re all set.</p>
  {/if}
  <!-- Re-created on every route change so each page fades in (query-string changes don't re-trigger it). -->
  {#key page.url.pathname}
    <div class="fade-in">{@render children()}</div>
  {/key}
</main>
{#if brand}
  <footer class="pb-6 text-center">
    <a href={resolve('/')} class="inline-flex min-h-11 items-center gap-2 text-xs text-muted hover:text-ink">
      Powered by <Logo size={16} /></a>
  </footer>
{/if}
</div>
