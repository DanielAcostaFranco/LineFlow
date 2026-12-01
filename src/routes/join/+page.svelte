<script lang="ts">
  import { resolve } from '$app/paths';
  import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<!-- Real "find a queue" screen goes here (GET /api/queues, POST /api/queues/:id/join). -->
<ComingSoon title="Join a queue" demoHref={resolve('/demo/join')} />
