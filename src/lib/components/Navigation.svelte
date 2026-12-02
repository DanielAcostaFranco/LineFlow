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

  // The product's real destinations per role. Screens still on sample data live under /demo.
  let links = $derived.by(() => {
    if (!user) return [{ href: resolve('/business'), label: 'For business', wide: true }];
    if (user.role === 'admin') return [{ href: resolve('/admin'), label: 'Dashboard', wide: false }];
    if (user.role === 'host') return [{ href: resolve('/host/dashboard'), label: 'My queues', wide: false }];
    return [{ href: resolve('/join'), label: 'Join a queue', wide: false }];
  });

  const isCurrent = (href: string) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  const linkClass = 'min-h-11 items-center whitespace-nowrap text-sm hover:underline hover:underline-offset-4 aria-[current=page]:font-medium aria-[current=page]:underline aria-[current=page]:underline-offset-4';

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

<nav aria-label="Main" class="border-b border-line bg-white">
  <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3">
    <a class="inline-flex min-h-11 shrink-0 items-center" href={resolve('/')} aria-label="LineFlow home">
      <span class="flex min-[360px]:hidden"><Logo size={32} wordmark={false} /></span>
      <span class="hidden min-[360px]:flex"><Logo size={32} /></span>
    </a>

    <div class="flex flex-wrap items-center gap-3 sm:gap-6">
      <a
        href={resolve('/demo')}
        aria-current={isCurrent(resolve('/demo')) ? 'page' : undefined}
        class="inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-line px-3 text-sm text-muted hover:border-action hover:text-ink aria-[current=page]:border-action aria-[current=page]:text-ink"
      >Demo</a>

      {#each links as link (link.href)}
        <a href={link.href} aria-current={isCurrent(link.href) ? 'page' : undefined} class={[linkClass, link.wide ? 'hidden sm:inline-flex' : 'inline-flex']}>{link.label}</a>
      {/each}

      {#if user}
        <a href={resolve('/account')} aria-current={isCurrent(resolve('/account')) ? 'page' : undefined} aria-label="Settings" class={[linkClass, 'inline-flex gap-2']}>
          <span aria-hidden="true" class="grid size-8 place-content-center overflow-hidden rounded-full border border-line bg-sage text-xs font-medium text-action">
            {#if user.image}<img src={user.image} alt="" class="size-full object-cover" />{:else}{initial}{/if}
          </span>
          <span class="hidden sm:inline">Settings</span>
        </a>
        <button type="button" class="min-h-11 whitespace-nowrap text-sm hover:underline hover:underline-offset-4 disabled:opacity-50" onclick={signOut} disabled={pending}>
          {pending ? 'Logging out…' : 'Log out'}
        </button>
      {:else}
        <a href={resolve('/login')} aria-current={isCurrent(resolve('/login')) ? 'page' : undefined} class={[linkClass, 'inline-flex']}>Log in</a>
        <a href={resolve('/signup')} class="inline-flex min-h-11 items-center whitespace-nowrap rounded-control bg-action px-4 text-sm font-medium text-white">Sign up</a>
      {/if}
    </div>
  </div>
  {#if message}<p role="alert" class="mx-auto max-w-5xl px-5 pb-3 text-sm text-red-800">{message}</p>{/if}
</nav>
