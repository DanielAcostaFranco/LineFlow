<script lang="ts">
  import BusinessSettings from '#lib/components/admin/BusinessSettings.svelte';

  let { data } = $props();
</script>

<svelte:head><title>Settings | {data.business.name} | LineFlow</title></svelte:head>
<BusinessSettings business={data.settings} canWrite={data.staff.emailVerified} />
