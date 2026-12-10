import { buildDailySummaries, businessDayStart, estimateFromSummaries, firstDayToRebuild, type QueueDailySummary } from './queue-daily-summaries';
import { businessDate, MIN_SAMPLES } from '../service-timing';
import { MongoServerError, ObjectId, type Collection, type Db, type Document, type ClientSession, type Filter } from 'mongodb';
import type { UserRole } from './schemas/user';
import type { MetricsVisit } from '../metrics-report';
import { QueueError, type AdminMetricRow, type EntryCounts, type EntryStatus, type QueueEntry, type QueueRecord, type QueueRepository } from './queue-domain';
import type {
  DirectoryUser, InvitationRecord, MemberRecord, OrganizationRecord, OrganizationRepository, UserDirectory
} from './organization-domain';

/**
 * MongoDB implementations of the domain repositories.
 * Our own collections use string UUID `_id`s; records expose them as `id`.
 */

type Stored<T extends { id: string }> = Omit<T, 'id'> & { _id: string };

export const COLLECTIONS = {
  organizations: 'organizations',
  members: 'organizationMembers',
  invitations: 'invitations',
  queues: 'queues',
  entries: 'queueEntries',
  dailySummaries: 'queueDailySummaries',
  /** Owned by better-auth. */
  users: 'user'
} as const;

function toDoc<T extends { id: string }>(record: T): Stored<T> {
  const { id, ...rest } = record;
  return { _id: id, ...rest } as Stored<T>;
}

function fromDoc<T extends { id: string }>(doc: Stored<T> | null): T | null {
  if (!doc) return null;
  const { _id, summaryRevision: _revision, ...rest } = doc as Stored<T> & { summaryRevision?: number };
  return { id: _id, ...rest } as unknown as T;
}

function fromDocs<T extends { id: string }>(docs: Stored<T>[]): T[] {
  return docs.map((doc) => fromDoc<T>(doc)!);
}

const isDuplicateKey = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

// ---------------------------------------------------------------------------
// Queues and entries
// ---------------------------------------------------------------------------

/**
 * Active entries carry `activeKey = "<queueId>:<customerId>"`, backed by a unique partial
 * index, so the database itself prevents two active tickets for one customer in one queue.
 */
type StoredEntry = Stored<QueueEntry> & { activeKey?: string };

function entryToDoc(entry: QueueEntry): StoredEntry {
  const doc: StoredEntry = toDoc(entry);
  if (entry.status === 'waiting' || entry.status === 'called') doc.activeKey = `${entry.queueId}:${entry.customerId}`;
  return doc;
}

function entryFromDoc(doc: StoredEntry | null): QueueEntry | null {
  if (!doc) return null;
  const { activeKey: _activeKey, ...rest } = doc;
  return fromDoc<QueueEntry>(rest);
}

export function createMongoQueueRepository(db: Db): QueueRepository {
  const queues = db.collection<Stored<QueueRecord>>(COLLECTIONS.queues);
  const entries = db.collection<StoredEntry>(COLLECTIONS.entries);

  const summaries = db.collection<QueueDailySummary>(COLLECTIONS.dailySummaries);

  const ACTIVE: EntryStatus[] = ['waiting', 'called'];
  const EXIT_FIELDS = ['calledAt', 'skippedAt', 'noShowAt', 'leftAt', 'closedAt', 'completedAt'] as const;

  // Business days (in the queue's timezone) that have visits joined before `before`.
  async function visitDaysBefore(queueId: string, timezone: string, before: string, session?: ClientSession) {
    const days = await entries.aggregate<{ _id: string | null }>([
      { $match: { queueId, joinedAt: { $lt: before } } },
      { $group: { _id: { $dateToString: { date: { $convert: { input: '$joinedAt', to: 'date', onError: null, onNull: null } }, format: '%Y-%m-%d', timezone } } } }
    ], { session }).toArray();
    return days.flatMap(day => day._id ? [day._id] : []);
  }

  // Lock the queue document before reading entries. Concurrent transactions on this
  // queue retry with a fresh snapshot; totals are rebuilt, never blindly incremented.
  // Only the days that can still change (today, drafts, missing days) are rebuilt: finalized
  // days are kept as stored, so the work follows recent activity instead of the whole history.
  async function reconcile(queueId: string, change?: (session: ClientSession) => Promise<void>, { allDays = false } = {}) {
    // Reads (page loads and the 5-second refreshes) must not lock the queue: many phones refreshing
    // at once made the locking transactions collide and retry, freezing the queue. A read rebuilds
    // the open days from a plain snapshot and saves them; rebuilding is idempotent, so concurrent
    // readers write the same summaries. Changes still lock the queue inside a transaction.
    if (!change) return rebuild(queueId, undefined, allDays);
    return db.client.withSession(async session => session.withTransaction(async () => {
      const locked = await queues.updateOne({ _id: queueId }, { $inc: { summaryRevision: 1 } }, { session });
      if (!locked.matchedCount) throw new QueueError(404, 'QUEUE_NOT_FOUND', 'Queue not found.');
      await change(session);
      return rebuild(queueId, session, allDays);
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  }

  async function rebuild(queueId: string, session: ClientSession | undefined, allDays: boolean) {
    {
      const stored0 = await queues.findOne({ _id: queueId }, { session });
      if (!stored0) throw new QueueError(404, 'QUEUE_NOT_FOUND', 'Queue not found.');
      const queue = fromDoc<QueueRecord>(stored0)!;
      const timestamp = Date.now();
      const today = businessDate(timestamp, queue.timezone);
      const dayStart = (day: string) => new Date(businessDayStart(day, queue.timezone)).toISOString();
      const stored = await summaries.find({ queueId }, { session, projection: { businessDate: 1, status: 1, timezone: 1, finalizedAt: 1 } }).toArray();
      const candidate = firstDayToRebuild(today, queue.timezone, stored, []);
      const from = candidate && firstDayToRebuild(today, queue.timezone, stored, await visitDaysBefore(queueId, queue.timezone, dayStart(candidate), session));
      // Visits joined since `from` started, plus older ones still waiting then (they count toward peaks).
      // Days before `from` are all finalized, i.e. none of their visits was active when that happened,
      // so only days finalized after `start` can hold such a visitor: that bounds the index scan.
      const start = from && dayStart(from);
      const carried = start && stored.filter(s => s.businessDate < from! && s.finalizedAt && s.finalizedAt >= start).map(s => s.businessDate).sort()[0];
      const filter: Filter<StoredEntry> = start
        ? { queueId, joinedAt: { $gte: carried ? dayStart(carried) : start }, $or: [{ joinedAt: { $gte: start } }, { status: { $in: ACTIVE } }, ...EXIT_FIELDS.map(field => ({ [field]: { $gte: start } }))] }
        : { queueId };
      const visits = (await entries.find(filter, { session }).toArray()).map(doc => entryFromDoc(doc)!);
      const previous = !from ? await summaries.find({ queueId }, { session }).toArray() : [
        // Earlier finalized days: all of them for the history list, else just the latest one that can seed the opening estimate.
        ...await summaries.find(
          allDays ? { queueId, businessDate: { $lt: from } } : { queueId, businessDate: { $lt: from }, status: 'finalized', timedServiceCount: { $gte: MIN_SAMPLES }, averageServiceSeconds: { $ne: null } },
          { session, sort: { businessDate: allDays ? 1 : -1 }, limit: allDays ? 0 : 1 }
        ).toArray(),
        ...await summaries.find({ queueId, businessDate: { $gte: from } }, { session }).toArray()
      ];
      const daily = buildDailySummaries(queue, visits, previous, timestamp, from);
      await summaries.bulkWrite(daily.map(summary => ({ replaceOne: { filter: { _id: summary._id }, replacement: summary, upsert: true } })), { session });
      const kept = from ? previous.filter(s => s.businessDate < from).sort((a, b) => a.businessDate.localeCompare(b.businessDate)) : [];
      return { daily: allDays ? [...kept, ...daily] : daily, minutes: estimateFromSummaries(queue, visits, daily, timestamp) };
    }
  }

  return {
    async getDailySummaries(queueId) { return (await reconcile(queueId, undefined, { allDays: true }))!.daily; },
    async listAdminDailySummaries(organizationId, days) {
      if (!days.length) return [];
      return summaries.find({ organizationId, $or: days }).toArray();
    },
    async getServiceEstimate(queueId) { return (await reconcile(queueId))!.minutes; },
    async createQueue(queue) { await queues.insertOne(toDoc(queue)); },
    async getQueue(id) { return fromDoc<QueueRecord>(await queues.findOne({ _id: id })); },
    async updateQueue(queue) { await reconcile(queue.id, async session => { await queues.replaceOne({ _id: queue.id }, toDoc(queue), { session }); }); },
    async deleteQueue(id) {
      // Admin delete removes the queue with its whole history, daily summaries included.
      await summaries.deleteMany({ queueId: id });
      await entries.deleteMany({ queueId: id });
      await queues.deleteOne({ _id: id });
    },
    async listQueuesForOrganization(organizationId) {
      return fromDocs<QueueRecord>(await queues.find({ organizationId }).sort({ createdAt: 1 }).toArray());
    },
    async listQueuesForHost(organizationId, userId) {
      return fromDocs<QueueRecord>(await queues.find({ organizationId, hostIds: userId }).sort({ createdAt: 1 }).toArray());
    },
    async listPublicQueues() {
      return fromDocs<QueueRecord>(await queues.find({ visibility: 'public', status: { $ne: 'closed' } }).sort({ name: 1 }).toArray());
    },
    async removeHostFromQueues(organizationId, userId) {
      await queues.updateMany({ organizationId, hostIds: userId }, { $pull: { hostIds: userId }, $set: { updatedAt: new Date().toISOString() } });
    },
    async claimTicketNumber(queueId, day) {
      // Pipeline update keeps the read-and-increment atomic, including the daily reset.
      const before = await queues.findOneAndUpdate(
        { _id: queueId },
        [{
          $set: {
            nextTicketNumber: { $cond: [{ $eq: ['$ticketDay', day] }, { $add: ['$nextTicketNumber', 1] }, 2] },
            ticketDay: day,
            updatedAt: new Date().toISOString()
          }
        }],
        { returnDocument: 'before' }
      );
      if (!before) throw new QueueError(404, 'QUEUE_NOT_FOUND', 'Queue not found.');
      return before.ticketDay === day ? before.nextTicketNumber : 1;
    },
    async countActiveEntries(queueIds) {
      const result: Record<string, EntryCounts> = {};
      if (queueIds.length === 0) return result;
      const rows = await entries.aggregate<{ _id: { queueId: string; status: 'waiting' | 'called' }; count: number }>([
        { $match: { queueId: { $in: queueIds }, status: { $in: ['waiting', 'called'] } } },
        { $group: { _id: { queueId: '$queueId', status: '$status' }, count: { $sum: 1 } } }
      ]).toArray();
      for (const row of rows) {
        result[row._id.queueId] ??= { waiting: 0, called: 0 };
        result[row._id.queueId][row._id.status] = row.count;
      }
      return result;
    },
    async listVisitsJoinedBetween(queueIds, start, end) {
      if (!queueIds.length) return [];
      const projection = { _id: 0, queueId: 1, status: 1, joinedAt: 1, calledAt: 1, serviceStartedAt: 1, completedAt: 1, noShowAt: 1, skippedAt: 1, leftAt: 1 };
      return entries.find({ queueId: { $in: queueIds }, joinedAt: { $gte: start, $lt: end } }, { projection })
        .toArray() as unknown as Promise<MetricsVisit[]>;
    },
    async aggregateAdminMetrics(queueIds, start, end) {
      if (!queueIds.length) return [];
      const fields = ['joinedAt', 'calledAt', 'completedAt', 'noShowAt', 'skippedAt', 'leftAt'];
      const inPeriod = (field: string) => ({ $and: [{ $gte: [`$${field}`, start] }, { $lte: [`$${field}`, end] }] });
      const count = (condition: Document) => ({ $sum: { $cond: [condition, 1, 0] } });
      const rows = await entries.aggregate<AdminMetricRow>([
        { $match: { queueId: { $in: queueIds }, $or: [
          { status: { $in: ['waiting', 'called'] } },
          ...fields.map((field) => ({ [field]: { $gte: start, $lte: end } }))
        ] } },
        { $set: {
          waitDuration: { $let: {
            vars: {
              joined: { $convert: { input: '$joinedAt', to: 'date', onError: null, onNull: null } },
              called: { $convert: { input: '$calledAt', to: 'date', onError: null, onNull: null } }
            },
            in: { $cond: [
              { $and: [inPeriod('calledAt'), { $ne: ['$$joined', null] }, { $ne: ['$$called', null] }, { $gte: ['$$called', '$$joined'] }] },
              { $subtract: ['$$called', '$$joined'] }, null
            ] }
          } }
        } },
        { $group: {
          _id: '$queueId',
          waiting: count({ $eq: ['$status', 'waiting'] }),
          called: count({ $eq: ['$status', 'called'] }),
          oldestWaitingAt: { $min: { $cond: [
            { $and: [{ $eq: ['$status', 'waiting'] }, { $lte: ['$joinedAt', end] }] }, '$joinedAt', null
          ] } },
          joinedToday: count(inPeriod('joinedAt')),
          completedToday: count(inPeriod('completedAt')),
          noShowToday: count(inPeriod('noShowAt')),
          skippedToday: count(inPeriod('skippedAt')),
          leftToday: count(inPeriod('leftAt')),
          waitMilliseconds: { $sum: { $ifNull: ['$waitDuration', 0] } },
          waitSamples: count({ $ne: ['$waitDuration', null] })
        } },
        { $project: { _id: 0, queueId: '$_id', waiting: 1, called: 1, oldestWaitingAt: 1, joinedToday: 1,
          completedToday: 1, noShowToday: 1, skippedToday: 1, leftToday: 1, waitMilliseconds: 1, waitSamples: 1 } }
      ]).toArray();
      return rows;
    },
    async listEntries(queueId) {
      return (await entries.find({ queueId }).sort({ joinedAt: 1 }).toArray()).map((doc) => entryFromDoc(doc)!);
    },
    async getEntry(id) { return entryFromDoc(await entries.findOne({ _id: id })); },
    async rateEntry(id, rating) {
      // One rating per visit: only a completed entry without a rating can be updated.
      const result = await entries.updateOne({ _id: id, status: 'completed', rating: { $exists: false } }, { $set: { rating } });
      return result.modifiedCount === 1;
    },
    async createEntry(entry) {
      try {
        await reconcile(entry.queueId, async session => { await entries.insertOne(entryToDoc(entry), { session }); });
      } catch (error) {
        if (isDuplicateKey(error)) throw new QueueError(409, 'ALREADY_JOINED', 'You already have an active ticket in this queue.');
        throw error;
      }
    },
    async updateEntry(entry) {
      await reconcile(entry.queueId, async session => {
        const current = entryFromDoc(await entries.findOne({ _id: entry.id }, { session }));
        if (!current) throw new QueueError(404, 'ENTRY_NOT_FOUND', 'Queue entry not found.');
        // A stale request must not undo a terminal state or restart a running timer.
        if (!['waiting', 'called'].includes(current.status)) {
          if (current.status === entry.status) return;
          throw new QueueError(409, 'INVALID_ENTRY_TRANSITION', 'This entry has already finished.');
        }
        const next = { ...entry, ...(current.serviceStartedAt ? { serviceStartedAt: current.serviceStartedAt } : {}) };
        await entries.replaceOne({ _id: entry.id }, entryToDoc(next), { session });
      });
    },
    async listActiveEntriesForCustomer(customerId) {
      return (await entries.find({ customerId, status: { $in: ['waiting', 'called'] } }).toArray()).map((doc) => entryFromDoc(doc)!);
    },
    async findActiveEntry(queueId, customerId) {
      return entryFromDoc(await entries.findOne({ activeKey: `${queueId}:${customerId}` }));
    }
  };
}

// ---------------------------------------------------------------------------
// Organizations, members, invitations
// ---------------------------------------------------------------------------

export function createMongoOrganizationRepository(db: Db): OrganizationRepository {
  const organizations = db.collection<Stored<OrganizationRecord>>(COLLECTIONS.organizations);
  const members = db.collection<Stored<MemberRecord>>(COLLECTIONS.members);
  const invitations = db.collection<Stored<InvitationRecord>>(COLLECTIONS.invitations);

  return {
    async createOrganization(organization) {
      // publicCode is random; retry on the (unlikely) collision.
      for (let attempt = 0; ; attempt++) {
        try {
          await organizations.insertOne(toDoc(organization));
          return;
        } catch (error) {
          if (!isDuplicateKey(error) || attempt >= 4) throw error;
          organization.publicCode = organization.publicCode.slice(1) + String.fromCharCode(65 + Math.floor(Math.random() * 26));
        }
      }
    },
    async getOrganization(id) { return fromDoc<OrganizationRecord>(await organizations.findOne({ _id: id })); },
    async findOrganizationByCode(publicCode) { return fromDoc<OrganizationRecord>(await organizations.findOne({ publicCode })); },
    async updateOrganization(organization) { await organizations.replaceOne({ _id: organization.id }, toDoc(organization)); },
    async createMember(member) {
      try {
        await members.insertOne(toDoc(member));
      } catch (error) {
        if (isDuplicateKey(error)) throw new QueueError(409, 'ALREADY_IN_ORGANIZATION', 'That person already belongs to an organization.');
        throw error;
      }
    },
    async updateMember(member) { await members.replaceOne({ _id: member.id }, toDoc(member)); },
    async getActiveMembership(userId) { return fromDoc<MemberRecord>(await members.findOne({ userId, status: 'active' })); },
    async listActiveMembers(organizationId) {
      return fromDocs<MemberRecord>(await members.find({ organizationId, status: 'active' }).sort({ createdAt: 1 }).toArray());
    },
    async createInvitation(invitation) { await invitations.insertOne(toDoc(invitation)); },
    async updateInvitation(invitation) { await invitations.replaceOne({ _id: invitation.id }, toDoc(invitation)); },
    async getInvitation(id) { return fromDoc<InvitationRecord>(await invitations.findOne({ _id: id })); },
    async findInvitationByTokenHash(tokenHash) { return fromDoc<InvitationRecord>(await invitations.findOne({ tokenHash })); },
    async listPendingInvitations(organizationId) {
      return fromDocs<InvitationRecord>(await invitations.find({ organizationId, status: 'pending' }).sort({ createdAt: -1 }).toArray());
    },
    async listPendingInvitationsForEmail(email) {
      return fromDocs<InvitationRecord>(await invitations.find({ email, status: 'pending' }).sort({ createdAt: -1 }).toArray());
    }
  };
}

// ---------------------------------------------------------------------------
// Users (better-auth's `user` collection, ObjectId `_id`)
// ---------------------------------------------------------------------------

type AuthUserDoc = Document & { _id: ObjectId; name: string; email: string; role?: UserRole };

function toDirectoryUser(doc: AuthUserDoc | null): DirectoryUser | null {
  if (!doc) return null;
  return { id: doc._id.toHexString(), name: doc.name, email: doc.email, role: doc.role ?? 'customer' };
}

function objectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

export function createMongoUserDirectory(db: Db): UserDirectory {
  const users: Collection<AuthUserDoc> = db.collection<AuthUserDoc>(COLLECTIONS.users);
  return {
    async findByEmail(email) { return toDirectoryUser(await users.findOne({ email: email.trim().toLowerCase() })); },
    async findById(id) {
      const _id = objectId(id);
      return _id ? toDirectoryUser(await users.findOne({ _id })) : null;
    },
    async setRole(userId, role) {
      const _id = objectId(userId);
      if (!_id) throw new QueueError(404, 'USER_NOT_FOUND', 'User not found.');
      await users.updateOne({ _id }, { $set: { role, updatedAt: new Date() } });
    }
  };
}

// ---------------------------------------------------------------------------
// Indexes
// ---------------------------------------------------------------------------

export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTIONS.dailySummaries).createIndex({ queueId: 1, businessDate: 1 }, { unique: true, name: "daily_summary_queue_day" }),
    db.collection(COLLECTIONS.organizations).createIndex({ publicCode: 1 }, { name: 'organizations_public_code', unique: true }),
    db.collection(COLLECTIONS.members).createIndex(
      { userId: 1 },
      { name: 'members_one_active_org_per_user', unique: true, partialFilterExpression: { status: 'active' } }
    ),
    db.collection(COLLECTIONS.members).createIndex({ organizationId: 1, status: 1 }, { name: 'members_org_status' }),
    db.collection(COLLECTIONS.invitations).createIndex({ tokenHash: 1 }, { name: 'invitations_token_hash', unique: true }),
    db.collection(COLLECTIONS.invitations).createIndex({ organizationId: 1, status: 1 }, { name: 'invitations_org_status' }),
    db.collection(COLLECTIONS.invitations).createIndex({ email: 1, status: 1 }, { name: 'invitations_email_status' }),
    db.collection(COLLECTIONS.queues).createIndex({ organizationId: 1, status: 1 }, { name: 'queues_org_status' }),
    db.collection(COLLECTIONS.queues).createIndex({ organizationId: 1, hostIds: 1 }, { name: 'queues_org_hosts' }),
    db.collection(COLLECTIONS.queues).createIndex({ visibility: 1, status: 1 }, { name: 'queues_visibility_status' }),
    db.collection(COLLECTIONS.entries).createIndex({ queueId: 1, status: 1, joinedAt: 1 }, { name: 'queue_entries_queue_status_joined_at' }),
    db.collection(COLLECTIONS.entries).createIndex({ queueId: 1, joinedAt: 1 }, { name: 'queue_entries_queue_joined_at' }),
    db.collection(COLLECTIONS.entries).createIndex({ queueId: 1, joinedAt: 1 }, { name: 'queue_entries_queue_joined_at' }),
    db.collection(COLLECTIONS.entries).createIndex({ customerId: 1, status: 1 }, { name: 'queue_entries_customer_status' }),
    db.collection(COLLECTIONS.entries).createIndex(
      { activeKey: 1 },
      { name: 'queue_entries_one_active_per_customer', unique: true, partialFilterExpression: { activeKey: { $exists: true } } }
    )
  ]);
}
