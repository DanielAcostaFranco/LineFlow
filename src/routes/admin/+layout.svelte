<script lang="ts">
  // Every admin page shares the sidebar; each section is its own page and loads only its own data.
  import AdminShell from '#lib/components/AdminShell.svelte';

  let { data, children } = $props();
</script>

<AdminShell organizationName={data.business.name} staffName={data.staff.name}>
  {#if !data.staff.emailVerified}
    <p class="rounded-control border border-line bg-sage p-3 text-sm">Verify your email to make changes. Until then you can view your team and queues.</p>
  {/if}
  {@render children()}
</AdminShell>
