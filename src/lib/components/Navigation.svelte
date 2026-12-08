<script lang="ts">
  import { resolve } from '$app/paths';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { authClient } from '#lib/client/auth.ts';
  import Logo from './Logo.svelte';

  let { user }: { user: { email: string; name?: string; image?: string | null; role?: string } | null } = $props();
  let initial = $derived((user?.name || user?.email || '?').trim()[0]?.toUpperCase() ?? '?');
  let pending = $state(false);
  let message = $state('');
  let menuOpen = $state(false);
  let menuButton: HTMLButtonElement;
  const menuId = $props.id();
  $effect(() => { page.url.pathname; menuOpen = false; accountOpen = false; });

  // Desktop account menu: the avatar opens Settings / Log out. (On mobile they sit in the main menu.)
  let accountOpen = $state(false);
  let accountRoot = $state<HTMLDivElement>();
  let accountButton = $state<HTMLButtonElement>();

  // The product's real destinations per role. Screens still on sample data live under /demo.
  let links = $derived.by(() => {
    if (!user) return [{ href: resolve('/business'), label: 'For business', wide: true }];
    if (user.role === 'admin') {
      return [
        { href: resolve('/admin'), label: 'Dashboard', wide: false },
        { href: resolve('/host/dashboard'), label: 'Queues', wide: false }
      ];
    }
    if (user.role === 'host') return [{ href: resolve('/host/dashboard'), label: 'My queues', wide: false }];
    return [{ href: resolve('/join'), label: 'Join a queue', wide: false }];
  });

  const isCurrent = (href: string) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  const linkClass = 'inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-muted transition-colors hover:bg-sage hover:text-ink aria-[current=page]:bg-sage aria-[current=page]:text-action';

  async function signOut() {
    pending = true;
    message = '';
    try {
      const { error } = await authClient.signOut();
      if (error) {
        message = 'Unable to log out. Please try again.';
        return;
      }
      await goto(resolve('/'), { invalidateAll: true });
    } catch {
      message = 'Unable to log out. Please try again.';
    } finally {
      pending = false;
    }
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== 'Escape') return;
    if (accountOpen) { accountOpen = false; accountButton?.focus(); }
    else if (menuOpen) { menuOpen = false; menuButton?.focus(); }
  }}
  onpointerdown={(event) => { if (accountOpen && !accountRoot?.contains(event.target as Node)) accountOpen = false; }}
/>

<header class="border-b border-line bg-canvas print:hidden">
  <nav aria-label="Main" class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
    <a class="inline-flex min-h-11 shrink-0 items-center rounded-control" href={resolve('/')} aria-label="LineFlow home">
      <Logo size={34} />
    </a>

    <button bind:this={menuButton} type="button" aria-expanded={menuOpen} aria-controls={menuId}
      class="inline-flex min-h-11 items-center gap-2 rounded-control border border-line bg-white px-3 text-sm font-medium sm:hidden"
      onclick={() => menuOpen = !menuOpen}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
        {#if menuOpen}<path d="m6 6 12 12M6 18 18 6" />{:else}<path d="M4 7h16M4 12h16M4 17h16" />{/if}
      </svg>
      {menuOpen ? 'Close' : 'Menu'}
    </button>

    <div id={menuId} class={[menuOpen ? 'flex' : 'hidden', 'w-full flex-col gap-1 border-t border-line pt-3 sm:flex sm:w-auto sm:flex-row sm:items-center sm:gap-1 sm:border-0 sm:pt-0']}>
      <!-- The demo is for visitors; signed-in people already have the real app. -->
      {#if !user}<a href={resolve('/demo')} aria-current={isCurrent(resolve('/demo')) ? 'page' : undefined} class={linkClass}>Demo</a>{/if}
      {#each links as link (link.href)}
        <a href={link.href} aria-current={isCurrent(link.href) ? 'page' : undefined} class={linkClass}>{link.label}</a>
      {/each}
      <div class="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-3 sm:mt-0 sm:ml-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
        {#if user}
          {#snippet avatar(size: string)}
            <span aria-hidden="true" class={['grid shrink-0 place-content-center overflow-hidden rounded-full border border-line bg-sage text-xs font-medium text-action', size]}>
              {#if user.image}<img src={user.image} alt="" class="size-full object-cover" />{:else}{initial}{/if}
            </span>
          {/snippet}

          <!-- Mobile (inside the Menu panel): who you are, then Settings and Log out. -->
          <div class="flex w-full flex-col gap-1 sm:hidden">
            <div class="flex items-center gap-3 px-3 py-2">
              {@render avatar('size-8')}
              <div class="min-w-0 text-sm">
                {#if user.name}<p class="truncate font-medium">{user.name}</p>{/if}
                <p class="truncate text-muted">{user.email}</p>
              </div>
            </div>
            <a href={resolve('/account')} aria-current={isCurrent(resolve('/account')) ? 'page' : undefined} class={linkClass}>Settings</a>
            <button type="button" class={[linkClass, 'disabled:opacity-50']} onclick={signOut} disabled={pending}>{pending ? 'Logging out…' : 'Log out'}</button>
          </div>

          <!-- Desktop: the avatar is the account menu. -->
          <div class="relative hidden sm:block" bind:this={accountRoot}>
            <button bind:this={accountButton} type="button" aria-label="Account menu" aria-expanded={accountOpen} aria-controls="account-menu"
              class={['grid size-11 place-content-center rounded-full transition-colors hover:bg-sage', accountOpen && 'bg-sage']}
              onclick={() => (accountOpen = !accountOpen)}>
              {@render avatar('size-8')}
            </button>
            {#if accountOpen}
              <div id="account-menu" class="absolute right-0 top-full z-50 mt-2 w-60 rounded-control border border-line bg-white py-2 text-sm shadow-lg">
                <div class="border-b border-line px-4 pb-3 pt-1">
                  {#if user.name}<p class="truncate font-medium">{user.name}</p>{/if}
                  <p class="truncate text-muted">{user.email}</p>
                </div>
                <a href={resolve('/account')} aria-current={isCurrent(resolve('/account')) ? 'page' : undefined}
                  class="mt-1 flex min-h-11 items-center px-4 hover:bg-sage aria-[current=page]:font-medium">Settings</a>
                <button type="button" onclick={signOut} disabled={pending}
                  class="flex min-h-11 w-full items-center px-4 text-left hover:bg-sage disabled:opacity-50">{pending ? 'Logging out…' : 'Log out'}</button>
              </div>
            {/if}
          </div>
        {:else}
          <a href={resolve('/login')} aria-current={isCurrent(resolve('/login')) ? 'page' : undefined} class={linkClass}>Log in</a>
          <a href={resolve('/signup')} aria-current={isCurrent(resolve('/signup')) ? 'page' : undefined} class="inline-flex min-h-11 items-center justify-center rounded-control bg-action px-4 text-sm font-medium text-white transition-colors hover:bg-ink">Sign up</a>
        {/if}
      </div>
    </div>
  </nav>
  {#if message}<p role="alert" class="mx-auto max-w-5xl px-5 pb-3 text-sm text-red-800">{message}</p>{/if}
</header>
