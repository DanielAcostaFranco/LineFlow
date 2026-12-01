<script lang="ts">
  // Placeholder only. The admin UI is being built separately; `data` already holds
  // organization, members, invitations and queues from +page.server.ts.

  let { data } = $props();
</script>

<svelte:head><title>Admin | LineFlow</title></svelte:head>
<section class="mx-auto max-w-2xl">
  <h1 class="text-3xl font-medium">{data.organization.name}</h1>
  <p class="mt-2 text-muted">Admin dashboard coming soon.</p>
</section>
