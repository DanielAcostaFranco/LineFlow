<script lang="ts">
  import { resolve } from '$app/paths';
  import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<!-- Real ticket screen goes here (GET/DELETE /api/entries/:id). -->
<ComingSoon title="Your ticket" demoHref={resolve('/demo/ticket')} />
