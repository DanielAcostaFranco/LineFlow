<script lang="ts">
  import TeamSection from '#lib/components/admin/TeamSection.svelte';
  import type { AdminInvitation, AdminMember } from '#lib/client/admin-api.ts';

  let { data } = $props();
</script>

<svelte:head><title>Team | {data.business.name} | LineFlow</title></svelte:head>
<TeamSection members={data.members as AdminMember[]} invitations={data.invitations as AdminInvitation[]}
  organizationName={data.business.name} myId={data.staff.id} canWrite={data.staff.emailVerified} />
