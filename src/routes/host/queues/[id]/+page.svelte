<script lang="ts">
  import { resolve } from '$app/paths';
  import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<!-- Real queue screen goes here (GET /api/queues/:id, next/complete/remove, open/pause). -->
<ComingSoon title="Manage queue" demoHref={resolve('/demo/host/queues/[id]', { id: 'CAMPUS' })} />
