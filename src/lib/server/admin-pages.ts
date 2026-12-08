import { customerAccessOf } from './organization-domain';
import { listQueues, type Actor, type QueueRecord } from './queue-domain';
import { deps } from './queue-repository';

export type AdminQueueRow = QueueRecord & {
  estimatedServiceMinutes: number; waitingCount: number; calledCount: number;
  customerAccess: NonNullable<QueueRecord['customerAccess']>; allowedEmailDomains: string[];
};

/** Every queue of the admin's organization, as the admin pages show them. */
export async function adminQueues(actor: Actor): Promise<AdminQueueRow[]> {
  const [queues, organization] = await Promise.all([
    listQueues(deps, actor),
    actor.organizationId ? deps.organizations.getOrganization(actor.organizationId) : null
  ]);
  // Older queues have no access setting of their own: show the organization's.
  const fallback = customerAccessOf(organization);
  return (queues as (QueueRecord & { estimatedServiceMinutes: number; waitingCount: number; calledCount: number })[]).map((queue) => ({
    ...queue,
    customerAccess: queue.customerAccess ?? fallback,
    allowedEmailDomains: queue.allowedEmailDomains ?? []
  }));
}
