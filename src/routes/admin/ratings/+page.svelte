<script lang="ts">
  import RatingsSection from '#lib/components/admin/RatingsSection.svelte';

  let { data } = $props();
</script>

<svelte:head><title>Ratings | {data.business.name} | LineFlow</title></svelte:head>
<RatingsSection ratings={data.ratings} />
