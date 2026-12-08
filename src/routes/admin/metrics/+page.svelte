<script lang="ts">
  import MetricsReport from '#lib/components/admin/MetricsReport.svelte';

  let { data } = $props();
</script>

<svelte:head><title>Metrics | {data.business.name} | LineFlow</title></svelte:head>
<MetricsReport report={data.report} problem={data.problem} />
