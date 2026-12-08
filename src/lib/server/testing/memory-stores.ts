import type { UserRole } from '../schemas/user';
import type { QueueDailySummary } from '../queue-daily-summaries';
import { QueueError, type Actor, type AdminMetricRow, type EntryCounts, type QueueEntry, type QueueRecord, type QueueRepository } from '../queue-domain';
import type {
  DirectoryUser, InvitationRecord, MemberRecord, OrganizationDeps, OrganizationRecord, OrganizationRepository, UserDirectory
} from '../organization-domain';

/** In-memory repositories with the same constraints as the MongoDB ones. For tests only. */
export function createMemoryDeps() {
  const queues = new Map<string, QueueRecord>();
  const entries = new Map<string, QueueEntry>();
  const organizations = new Map<string, OrganizationRecord>();
  const members = new Map<string, MemberRecord>();
  const invitations = new Map<string, InvitationRecord>();
  const users = new Map<string, DirectoryUser>();
  const dailySummaries = new Map<string, QueueDailySummary>();
  const copy = <T>(value: T): T => structuredClone(value);
  const isActive = (entry: QueueEntry) => entry.status === 'waiting' || entry.status === 'called';

  const queueRepo: QueueRepository = {
    async listAdminDailySummaries(organizationId, days) {
      return [...dailySummaries.values()].filter((summary) =>
        summary.organizationId === organizationId &&
        days.some((day) => day.queueId === summary.queueId && day.businessDate === summary.businessDate)).map(copy);
    },
    async createQueue(queue) { queues.set(queue.id, copy(queue)); },
    async getQueue(id) { return copy(queues.get(id) ?? null); },
    async updateQueue(queue) { queues.set(queue.id, copy(queue)); },
    async deleteQueue(id) {
      for (const [entryId, entry] of entries) if (entry.queueId === id) entries.delete(entryId);
      queues.delete(id);
    },
    async listQueuesForOrganization(organizationId) { return [...queues.values()].filter((q) => q.organizationId === organizationId).map(copy); },
    async listQueuesForHost(organizationId, userId) {
      return [...queues.values()].filter((q) => q.organizationId === organizationId && q.hostIds.includes(userId)).map(copy);
    },
    async listPublicQueues() { return [...queues.values()].filter((q) => q.visibility === 'public' && q.status !== 'closed').map(copy); },
    async removeHostFromQueues(organizationId, userId) {
      for (const queue of queues.values()) {
        if (queue.organizationId === organizationId) queue.hostIds = queue.hostIds.filter((id) => id !== userId);
      }
    },
    async claimTicketNumber(queueId, day) {
      const queue = queues.get(queueId);
      if (!queue) throw new QueueError(404, 'QUEUE_NOT_FOUND', 'Queue not found.');
      const number = queue.ticketDay === day ? queue.nextTicketNumber : 1;
      queue.ticketDay = day;
      queue.nextTicketNumber = number + 1;
      return number;
    },
    async countActiveEntries(queueIds) {
      const result: Record<string, EntryCounts> = {};
      for (const entry of entries.values()) {
        if (!queueIds.includes(entry.queueId) || !isActive(entry)) continue;
        result[entry.queueId] ??= { waiting: 0, called: 0 };
        result[entry.queueId][entry.status as 'waiting' | 'called']++;
      }
      return result;
    },
    async listVisitsJoinedBetween(queueIds, start, end) {
      return [...entries.values()]
        .filter((entry) => queueIds.includes(entry.queueId) && entry.joinedAt >= start && entry.joinedAt < end)
        .map(({ queueId, status, joinedAt, calledAt, serviceStartedAt, completedAt, noShowAt, skippedAt, leftAt }) =>
          ({ queueId, status, joinedAt, calledAt, serviceStartedAt, completedAt, noShowAt, skippedAt, leftAt }));
    },
    async aggregateAdminMetrics(queueIds, start, end) {
      const rows = new Map<string, AdminMetricRow>();
      const inPeriod = (value?: string) => value !== undefined && value >= start && value <= end;
      for (const entry of entries.values()) {
        if (!queueIds.includes(entry.queueId)) continue;
        let row = rows.get(entry.queueId);
        if (!row) {
          row = { queueId: entry.queueId, waiting: 0, called: 0, oldestWaitingAt: null, joinedToday: 0,
            completedToday: 0, noShowToday: 0, skippedToday: 0, leftToday: 0, waitMilliseconds: 0, waitSamples: 0 };
          rows.set(entry.queueId, row);
        }
        if (entry.status === 'waiting') {
          row.waiting++;
          if (entry.joinedAt <= end && (!row.oldestWaitingAt || entry.joinedAt < row.oldestWaitingAt)) row.oldestWaitingAt = entry.joinedAt;
        }
        if (entry.status === 'called') row.called++;
        if (inPeriod(entry.joinedAt)) row.joinedToday++;
        if (inPeriod(entry.completedAt)) row.completedToday++;
        if (inPeriod(entry.noShowAt)) row.noShowToday++;
        if (inPeriod(entry.skippedAt)) row.skippedToday++;
        if (inPeriod(entry.leftAt)) row.leftToday++;
        if (inPeriod(entry.calledAt)) {
          const duration = Date.parse(entry.calledAt!) - Date.parse(entry.joinedAt);
          if (Number.isFinite(duration) && duration >= 0) { row.waitMilliseconds += duration; row.waitSamples++; }
        }
      }
      return [...rows.values()];
    },
    async listEntries(queueId) { return [...entries.values()].filter((e) => e.queueId === queueId).map(copy); },
    async getEntry(id) { return copy(entries.get(id) ?? null); },
    async createEntry(entry) {
      if ([...entries.values()].some((e) => e.queueId === entry.queueId && e.customerId === entry.customerId && isActive(e))) {
        throw new QueueError(409, 'ALREADY_JOINED', 'You already have an active ticket in this queue.');
      }
      entries.set(entry.id, copy(entry));
    },
    async updateEntry(entry) { entries.set(entry.id, copy(entry)); },
    async rateEntry(id, rating) {
      const entry = entries.get(id);
      if (!entry || entry.status !== 'completed' || entry.rating) return false;
      entries.set(id, { ...entry, rating: { ...rating } });
      return true;
    },
    async listActiveEntriesForCustomer(customerId) {
      return [...entries.values()].filter((e) => e.customerId === customerId && isActive(e)).map(copy);
    },
    async findActiveEntry(queueId, customerId) {
      return copy([...entries.values()].find((e) => e.queueId === queueId && e.customerId === customerId && isActive(e)) ?? null);
    }
  };

  const orgRepo: OrganizationRepository = {
    async createOrganization(organization) { organizations.set(organization.id, copy(organization)); },
    async getOrganization(id) { return copy(organizations.get(id) ?? null); },
    async findOrganizationByCode(publicCode) { return copy([...organizations.values()].find((o) => o.publicCode === publicCode) ?? null); },
    async updateOrganization(organization) { organizations.set(organization.id, copy(organization)); },
    async createMember(member) {
      if ([...members.values()].some((m) => m.userId === member.userId && m.status === 'active')) {
        throw new QueueError(409, 'ALREADY_IN_ORGANIZATION', 'That person already belongs to an organization.');
      }
      members.set(member.id, copy(member));
    },
    async updateMember(member) { members.set(member.id, copy(member)); },
    async getActiveMembership(userId) { return copy([...members.values()].find((m) => m.userId === userId && m.status === 'active') ?? null); },
    async listActiveMembers(organizationId) {
      return [...members.values()].filter((m) => m.organizationId === organizationId && m.status === 'active').map(copy);
    },
    async createInvitation(invitation) { invitations.set(invitation.id, copy(invitation)); },
    async updateInvitation(invitation) { invitations.set(invitation.id, copy(invitation)); },
    async getInvitation(id) { return copy(invitations.get(id) ?? null); },
    async findInvitationByTokenHash(tokenHash) { return copy([...invitations.values()].find((i) => i.tokenHash === tokenHash) ?? null); },
    async listPendingInvitations(organizationId) {
      return [...invitations.values()].filter((i) => i.organizationId === organizationId && i.status === 'pending').map(copy);
    },
    async listPendingInvitationsForEmail(email) {
      return [...invitations.values()].filter((i) => i.email === email && i.status === 'pending').map(copy);
    }
  };

  const userDirectory: UserDirectory = {
    async findByEmail(email) { return copy([...users.values()].find((u) => u.email === email.trim().toLowerCase()) ?? null); },
    async findById(id) { return copy(users.get(id) ?? null); },
    async setRole(userId, role) {
      const user = users.get(userId);
      if (user) user.role = role;
    }
  };

  const deps: OrganizationDeps = { queues: queueRepo, organizations: orgRepo, users: userDirectory };

  /** Registers a user and returns an Actor that reflects their current membership. */
  function addUser(id: string, email = `${id}@example.com`, verifiedEmail = true) {
    users.set(id, { id, name: id, email, role: 'customer' });
    return { actor: () => actorFor(id, verifiedEmail) };
  }

  async function actorFor(id: string, verifiedEmail = true): Promise<Actor> {
    const user = users.get(id)!;
    const membership = await orgRepo.getActiveMembership(id);
    return {
      id, name: user.name, email: user.email, verifiedEmail,
      role: (membership?.role ?? 'customer') as Exclude<UserRole, never>,
      organizationId: membership?.organizationId ?? null
    };
  }

  return { deps, addUser, actorFor, users, entries, invitations, dailySummaries };
}
