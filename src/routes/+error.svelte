<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';

  const titles: Record<number, string> = {
    401: 'Please log in',
    403: 'You don’t have access to this page',
    404: 'Page not found'
  };
  let title = $derived(titles[page.status] ?? 'Something went wrong');
</script>

<svelte:head><title>{title} | LineFlow</title></svelte:head>
<section class="mx-auto max-w-md rounded-control border border-line bg-white p-6 sm:p-8">
  <p class="text-sm font-medium text-muted">Error {page.status}</p>
  <h1 class="mt-2 text-3xl font-medium tracking-tight">{title}</h1>
  {#if page.error?.message && page.status !== 404}<p class="mt-3 text-muted">{page.error.message}</p>{/if}
  <div class="mt-6 flex flex-wrap gap-3">
    <a href={resolve('/home')} class="inline-flex min-h-11 items-center rounded-control border border-action bg-action px-4 font-medium text-white">Go to my home page</a>
    <a href={resolve('/')} class="inline-flex min-h-11 items-center rounded-control border border-line bg-white px-4 font-medium">LineFlow home</a>
  </div>
</section>
