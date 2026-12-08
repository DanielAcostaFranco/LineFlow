<script lang="ts">
  import QueuesSection from '#lib/components/admin/QueuesSection.svelte';
  import type { AdminMember, AdminQueue } from '#lib/client/admin-api.ts';

  let { data } = $props();
</script>

<svelte:head><title>Queues | {data.business.name} | LineFlow</title></svelte:head>
<QueuesSection queues={data.queues as AdminQueue[]} members={data.members as AdminMember[]} canWrite={data.staff.emailVerified} />
