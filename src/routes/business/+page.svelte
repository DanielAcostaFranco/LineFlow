<script lang="ts">
  import { resolve } from '$app/paths';

  const features = [
    { icon: 'queues', title: 'Queues for every service', body: 'Advising, tutoring, front desk. One line each.' },
    { icon: 'team', title: 'Your team, your rules', body: 'Invite hosts and choose who runs each line.' },
    { icon: 'shift', title: 'Open by shift', body: 'Hosts start and stop lines and call the next person.' },
    { icon: 'access', title: 'You decide who joins', body: 'Guests with a captcha, or accounts only.' }
  ] as const;
</script>

<svelte:head>
  <title>LineFlow for business</title>
  <meta name="description" content="Create queues, invite your team and let customers wait from their phone." />
</svelte:head>

<section class="mx-auto max-w-2xl pt-4 text-center sm:pt-10" aria-labelledby="business-heading">
  <p class="text-sm font-medium text-muted">For business</p>
  <h1 id="business-heading" class="mt-2 text-balance text-4xl font-medium tracking-tight sm:text-5xl">Run your lines,<br class="sm:hidden" /> not a crowd.</h1>
  <p class="mx-auto mt-5 max-w-lg text-lg text-muted">Customers wait from their phone. Your team calls them in when it’s time.</p>
</section>

<ul class="mx-auto mt-14 grid max-w-3xl gap-4 sm:mt-16 sm:grid-cols-2">
  {#each features as feature (feature.title)}
    <li class="flex gap-4 rounded-control border border-line bg-white p-5">
      <span aria-hidden="true" class="grid size-10 shrink-0 place-content-center rounded-control bg-sage text-action">
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          {#if feature.icon === 'queues'}
            <path d="M4 7h16M4 12h11M4 17h6" />
          {:else if feature.icon === 'team'}
            <circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="17" cy="9" r="2.5" /><path d="M15.5 14.2A4.5 4.5 0 0 1 20.5 19" />
          {:else if feature.icon === 'shift'}
            <circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" />
          {:else}
            <path d="M12 3l7 3v5c0 4.4-3 8.2-7 10-4-1.8-7-5.6-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" />
          {/if}
        </svg>
      </span>
      <div>
        <h2 class="font-medium">{feature.title}</h2>
        <p class="mt-1 text-sm text-muted">{feature.body}</p>
      </div>
    </li>
  {/each}
</ul>

<section class="mx-auto mt-14 max-w-md text-center sm:mt-16" aria-label="Get started">
  <a href={resolve('/signup/business')} class="inline-flex min-h-11 items-center rounded-control bg-action px-6 font-medium text-white">Create a business account</a>
  <p class="mt-4 text-sm text-muted">
    Already have one? <a href={resolve('/login')} class="text-ink underline underline-offset-4">Log in</a>
    · <a href={resolve('/demo/host')} class="text-ink underline underline-offset-4">Try the host demo</a>
  </p>
</section>
