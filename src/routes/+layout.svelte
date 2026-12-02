<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import Navigation from '#lib/components/Navigation.svelte';
  import VerifyEmailBanner from '#lib/components/VerifyEmailBanner.svelte';
  let { children, data } = $props();
</script>

<a href="#main" class="sr-only bg-white p-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50">Skip to content</a>
<Navigation user={data.user} />
<main id="main" tabindex="-1" class="mx-auto max-w-5xl px-5 py-10 sm:py-16">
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
