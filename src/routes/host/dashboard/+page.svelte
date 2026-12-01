<script lang="ts">
  import { resolve } from '$app/paths';
  import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<!-- Real host dashboard goes here (GET /api/queues). -->
<ComingSoon title="My queues" demoHref={resolve('/demo/host')} />
