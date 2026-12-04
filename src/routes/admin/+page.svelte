<script lang="ts">
  // Real admin dashboard. Data comes from +page.server.ts (organization, members, invitations, queues);
  // changes go through the /api/organization and /api/queues endpoints, then the page reloads its data.
  import AdminShell from '#lib/components/AdminShell.svelte';
  import QueuesSection from '#lib/components/admin/QueuesSection.svelte';
  import RatingsSection from '#lib/components/admin/RatingsSection.svelte';
  import TeamSection from '#lib/components/admin/TeamSection.svelte';
  import type { AdminInvitation, AdminMember, AdminQueue } from '#lib/client/admin-api.ts';

  let { data } = $props();

  let members = $derived(('members' in data ? data.members : []) as AdminMember[]);
  let invitations = $derived(('invitations' in data ? data.invitations : []) as AdminInvitation[]);
  // Admins always get full queue records; default hostIds just in case a public summary slips through.
  let queues = $derived(data.queues.map((q): AdminQueue => ({ ...q, hostIds: 'hostIds' in q && Array.isArray(q.hostIds) ? (q.hostIds as string[]) : [] })));
  let canWrite = $derived(data.emailVerified);

  let stats = $derived([
    ['Team members', members.length],
    ['Hosts', members.filter((m) => m.role === 'host').length],
    ['Open queues', queues.filter((q) => q.status === 'open').length],
    ['Waiting now', queues.reduce((sum, q) => sum + q.waitingCount, 0)]
  ] as const);
</script>

<svelte:head><title>Admin | {data.organization.name} | LineFlow</title></svelte:head>
<AdminShell organizationName={data.organization.name} staffName={data.staff.name}>
  <section id="overview" aria-labelledby="overview-heading" class="scroll-mt-4">
    <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Admin workspace</p>
    <h1 id="overview-heading" class="mt-1 text-3xl font-medium tracking-tight">{data.organization.name}</h1>
    <p class="mt-1 text-sm text-muted">Organization code <strong class="text-ink tracking-wider">{data.organization.publicCode}</strong></p>
    {#if !canWrite}
      <p class="mt-4 rounded-control border border-line bg-sage p-3 text-sm">Verify your email to make changes. Until then you can view your team and queues.</p>
    {/if}
    <dl class="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {#each stats as [label, value] (label)}
        <div class="rounded-xl border border-line bg-white p-4">
          <dt class="text-xs text-muted">{label}</dt>
          <dd class="mt-2 text-3xl font-medium tabular-nums">{value}</dd>
        </div>
      {/each}
    </dl>
  </section>

  <TeamSection {members} {invitations} organizationName={data.organization.name} myId={data.staff.id} {canWrite} />
  <QueuesSection {queues} {members} {canWrite} />
  <RatingsSection ratings={data.ratings} />
</AdminShell>
