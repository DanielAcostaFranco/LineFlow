import type { MetricsVisit } from '../metrics-report';
import type { QueueDailySummary } from './queue-daily-summaries';
import { businessDate } from '../service-timing';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { customerAccessOf, publicDirectoryOf, type OrganizationRecord, type OrganizationRepository } from './organization-domain';

/**
 * Who may join a queue: the organization-wide modes plus `organization_email`, which needs a
 * verified account whose email is on one of the queue's `allowedEmailDomains` (e.g. byu.edu).
 */
// Listed out (not spread from CUSTOMER_ACCESS_MODES) because the two domain modules import each other.
export const QUEUE_ACCESS_MODES = ['guest', 'account', 'verified_account', 'organization_email'] as const;
export type QueueAccess = (typeof QUEUE_ACCESS_MODES)[number];

const EmailDomainSchema = z.string().trim().toLowerCase().transform((value) => value.replace(/^@/, ''))
  .pipe(z.string().regex(/^(?=.{3,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, 'Use a domain like example.edu.'));
const EmailDomainsSchema = z.array(EmailDomainSchema).max(10).transform((domains) => [...new Set(domains)]);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Queue lifecycle:
 * - `paused`  = "stopped". New queues start here. Nobody can join, but people already in
 *               line keep their place and the host can keep calling them.
 * - `open`    = "started" for the day/shift. Customers can join.
 * - `closed`  = permanently closed by an admin. Active tickets are closed too.
 */
export type QueueStatus = 'open' | 'paused' | 'closed';
export type EntryStatus = 'waiting' | 'called' | 'completed' | 'skipped' | 'no_show' | 'left' | 'closed';
export type RemovalReason = 'no_show' | 'skipped';
export type Visibility = 'public' | 'private';
export type ClosedReason = 'queue_closed' | 'access_revoked' | 'organization_deactivated';
export type ActorRole = 'admin' | 'host' | 'customer';

export interface Actor {
  id: string;
  name?: string;
  email?: string;
  /** Effective role, taken from the active organization membership (customer when none). */
  role: ActorRole;
  verifiedEmail: boolean;
  organizationId: string | null;
  /** Anonymous visitor identified by a browser cookie (no account). Always a customer. */
  isGuest?: boolean;
}

export interface QueueRecord {
  id: string;
  organizationId: string;
  createdBy: string;
  /** Users (hosts or admins of the organization) allowed to run this queue. */
  hostIds: string[];
  name: string;
  visibility: Visibility;
  status: QueueStatus;
  capacity: number;
  serviceSlots: number;
  averageServiceMinutes: number;
  timezone: string;
  ticketDay: string;
  nextTicketNumber: number;
  admissionClosedOn?: string;
  privateLinkVersion: number;
  /** Who may join: guests (name + captcha) or account holders. Missing on older queues: the organization's setting applies. */
  customerAccess?: QueueAccess;
  /** For `organization_email`: email domains allowed to join, lowercase without "@". */
  allowedEmailDomains?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface QueueEntry {
  id: string;
  queueId: string;
  customerId: string;
  customerName: string;
  ticketCode: string;
  status: EntryStatus;
  joinedAt: string;
  calledAt?: string;
  /** When the host started serving a called customer (they arrived at the counter). */
  serviceStartedAt?: string;
  completedAt?: string;
  skippedAt?: string;
  noShowAt?: string;
  leftAt?: string;
  closedAt?: string;
  closedReason?: ClosedReason;
  /** Staff member who called, completed, skipped or marked the entry as a no-show. */
  handledBy?: string;
  /** The customer's rating of a completed visit. */
  rating?: ServiceRating;
}

export interface ServiceRating {
  stars: number;
  comment?: string;
  ratedAt: string;
}

export interface EntryCounts {
  waiting: number;
  called: number;
}

export interface AdminMetricRow {
  queueId: string;
  waiting: number;
  called: number;
  oldestWaitingAt: string | null;
  joinedToday: number;
  completedToday: number;
  noShowToday: number;
  skippedToday: number;
  leftToday: number;
  waitMilliseconds: number;
  waitSamples: number;
}

export interface QueueRepository {
  getDailySummaries?(queueId: string): Promise<QueueDailySummary[]>;
  getServiceEstimate?(queueId: string): Promise<number>;
  createQueue(queue: QueueRecord): Promise<void>;
  getQueue(queueId: string): Promise<QueueRecord | null>;
  updateQueue(queue: QueueRecord): Promise<void>;
  /** Removes the queue and every entry in it. */
  deleteQueue(queueId: string): Promise<void>;
  listQueuesForOrganization(organizationId: string): Promise<QueueRecord[]>;
  listQueuesForHost(organizationId: string, userId: string): Promise<QueueRecord[]>;
  listPublicQueues(): Promise<QueueRecord[]>;
  removeHostFromQueues(organizationId: string, userId: string): Promise<void>;
  /** Atomically reserves the next ticket number for `day`, restarting at 1 on a new day. */
  claimTicketNumber(queueId: string, day: string): Promise<number>;
  countActiveEntries(queueIds: string[]): Promise<Record<string, EntryCounts>>;
  aggregateAdminMetrics(queueIds: string[], start: string, end: string): Promise<AdminMetricRow[]>;
  listAdminDailySummaries(organizationId: string, days: { queueId: string; businessDate: string }[]): Promise<QueueDailySummary[]>;
  /** Visits (timestamps only, no customer data) that joined these queues in [start, end). ISO strings. */
  listVisitsJoinedBetween(queueIds: string[], start: string, end: string): Promise<MetricsVisit[]>;
  listEntries(queueId: string): Promise<QueueEntry[]>;
  getEntry(entryId: string): Promise<QueueEntry | null>;
  /** Must reject a second active (waiting/called) entry for the same customer and queue. */
  createEntry(entry: QueueEntry): Promise<void>;
  updateEntry(entry: QueueEntry): Promise<void>;
  /** Saves a rating on a completed entry that has none yet; false if it was already rated. */
  rateEntry(entryId: string, rating: ServiceRating): Promise<boolean>;
  findActiveEntry(queueId: string, customerId: string): Promise<QueueEntry | null>;
  /** Waiting or called entries of one customer, across all queues. */
  listActiveEntriesForCustomer(customerId: string): Promise<QueueEntry[]>;
}

export interface Deps {
  queues: QueueRepository;
  organizations: OrganizationRepository;
}

export class QueueError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

export const CreateQueueInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  visibility: z.enum(['public', 'private']).default('public'),
  capacity: z.number().int().min(1).max(1000),
  serviceSlots: z.number().int().min(1).max(100).default(1),
  averageServiceMinutes: z.number().min(0).max(600).default(5),
  timezone: z.string().min(1).optional(),
  hostIds: z.array(z.string().min(1)).max(100).default([]),
  customerAccess: z.enum(QUEUE_ACCESS_MODES).optional(),
  allowedEmailDomains: EmailDomainsSchema.optional()
});
export type CreateQueueInput = z.input<typeof CreateQueueInputSchema>;

/** Settings any assigned host may change. */
const HostSettingsSchema = z.object({
  capacity: z.number().int().min(1).max(1000).optional(),
  serviceSlots: z.number().int().min(1).max(100).optional(),
  averageServiceMinutes: z.number().min(0).max(600).optional()
});
/** Settings only an organization admin may change. */
const AdminSettingsSchema = HostSettingsSchema.extend({
  name: z.string().trim().min(1).max(80).optional(),
  visibility: z.enum(['public', 'private']).optional(),
  customerAccess: z.enum(QUEUE_ACCESS_MODES).optional(),
  allowedEmailDomains: EmailDomainsSchema.optional()
});

function assertDomainsFor(queue: Pick<QueueRecord, 'customerAccess' | 'allowedEmailDomains'>) {
  if (queue.customerAccess === 'organization_email' && !queue.allowedEmailDomains?.length) {
    throw new QueueError(400, 'EMAIL_DOMAIN_REQUIRED', 'Add at least one email domain, like example.edu.');
  }
}

/** True when `email` is on one of `domains` (subdomains count: cs.byu.edu matches byu.edu). */
export function emailMatchesDomains(email: string | undefined, domains: string[]): boolean {
  const domain = email?.trim().toLowerCase().split('@')[1];
  return !!domain && domains.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}
export type UpdateQueueInput = z.input<typeof AdminSettingsSchema>;

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join('.') || 'body';
    throw new QueueError(400, 'INVALID_INPUT', `${path}: ${issue?.message ?? 'Invalid input.'}`);
  }
  return result.data;
}

// ---------------------------------------------------------------------------
// Permissions
// ---------------------------------------------------------------------------

const activeStatuses = new Set<EntryStatus>(['waiting', 'called']);
const now = () => new Date().toISOString();

export function isActiveEntry(entry: QueueEntry): boolean {
  return activeStatuses.has(entry.status);
}

export function isOrganizationAdmin(actor: Actor, organizationId: string): boolean {
  return actor.role === 'admin' && actor.organizationId === organizationId;
}

/** Admins run every queue in their organization; hosts run the queues they are assigned to. */
export function canHostQueue(actor: Actor, queue: QueueRecord): boolean {
  if (isOrganizationAdmin(actor, queue.organizationId)) return true;
  return actor.role === 'host' && actor.organizationId === queue.organizationId && queue.hostIds.includes(actor.id);
}

/** Staff (admins and hosts) must verify their email before changing anything. */
export function assertStaffVerified(actor: Actor): void {
  if (!actor.verifiedEmail) {
    throw new QueueError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email to do this. Check your inbox (or spam folder) for the link.');
  }
}

/** Admin of an organization. `write` (the default) also requires a verified email. */
export function assertAdmin(actor: Actor, { write = true }: { write?: boolean } = {}): string {
  if (actor.role !== 'admin' || !actor.organizationId) {
    throw new QueueError(403, 'FORBIDDEN', 'Organization admin permissions are required.');
  }
  if (write) assertStaffVerified(actor);
  return actor.organizationId;
}

function assertCanHost(actor: Actor, queue: QueueRecord): void {
  if (!canHostQueue(actor, queue)) throw new QueueError(403, 'FORBIDDEN', 'You are not assigned to this queue.');
  assertStaffVerified(actor);
}

function assertQueueAdmin(actor: Actor, queue: QueueRecord): void {
  if (!isOrganizationAdmin(actor, queue.organizationId)) {
    throw new QueueError(403, 'FORBIDDEN', 'Only an organization admin can do this.');
  }
  assertStaffVerified(actor);
}

function requireQueue(queue: QueueRecord | null): QueueRecord {
  if (!queue) throw new QueueError(404, 'QUEUE_NOT_FOUND', 'Queue not found.');
  return queue;
}

function requireEntry(entry: QueueEntry | null): QueueEntry {
  if (!entry) throw new QueueError(404, 'ENTRY_NOT_FOUND', 'Queue entry not found.');
  return entry;
}

async function assertAssignableHosts(deps: Deps, organizationId: string, hostIds: string[]): Promise<string[]> {
  const unique = [...new Set(hostIds)];
  for (const userId of unique) {
    const member = await deps.organizations.getActiveMembership(userId);
    if (!member || member.organizationId !== organizationId) {
      throw new QueueError(400, 'INVALID_HOST', `User ${userId} is not a host or admin of this organization.`);
    }
  }
  return unique;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dayKey(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(date);
}

function dayPrefix(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(date).slice(0, 2);
}

function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();
  } catch {
    throw new QueueError(400, 'INVALID_TIMEZONE', 'A valid IANA timezone is required.');
  }
}

export function positionFor(entries: QueueEntry[], entryId: string): number | null {
  const waiting = entries
    .filter((entry) => entry.status === 'waiting')
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  const index = waiting.findIndex((entry) => entry.id === entryId);
  return index === -1 ? null : index + 1;
}

export function publicEntry(entry: QueueEntry, entries: QueueEntry[]): QueueEntry & { position: number | null } {
  return { ...entry, position: positionFor(entries, entry.id) };
}

/** Fields safe to show anyone who can see the queue. */
/** The queue's own access setting, or its organization's for queues created before it existed. */
export function queueAccess(queue: QueueRecord, organization: Pick<OrganizationRecord, 'customerAccess'> | null | undefined): QueueAccess {
  return queue.customerAccess ?? customerAccessOf(organization);
}

export function publicQueue(queue: QueueRecord) {
  const { id, organizationId, name, visibility, status, capacity, serviceSlots, averageServiceMinutes, timezone } = queue;
  return { id, organizationId, name, visibility, status, capacity, serviceSlots, averageServiceMinutes, timezone };
}

// ---------------------------------------------------------------------------
// Queue management (admin creates/closes/assigns; hosts start/stop/edit settings)
// ---------------------------------------------------------------------------

export async function createQueue(deps: Deps, actor: Actor, rawInput: unknown): Promise<QueueRecord> {
  const organizationId = assertAdmin(actor);
  const input = parseInput(CreateQueueInputSchema, rawInput);
  const organization = await deps.organizations.getOrganization(organizationId);
  if (!organization) throw new QueueError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
  const timezone = input.timezone ?? organization.timezone;
  assertTimezone(timezone);
  const hostIds = await assertAssignableHosts(deps, organizationId, input.hostIds);
  const timestamp = now();
  const queue: QueueRecord = {
    id: randomUUID(),
    organizationId,
    createdBy: actor.id,
    hostIds,
    name: input.name,
    visibility: input.visibility,
    status: 'paused',
    capacity: input.capacity,
    serviceSlots: input.serviceSlots,
    averageServiceMinutes: input.averageServiceMinutes,
    timezone,
    ticketDay: dayKey(new Date(), timezone),
    nextTicketNumber: 1,
    privateLinkVersion: 1,
    // Left unset, the queue follows the organization's default.
    ...(input.customerAccess ? { customerAccess: input.customerAccess } : {}),
    allowedEmailDomains: input.allowedEmailDomains ?? [],
    createdAt: timestamp,
    updatedAt: timestamp
  };
  assertDomainsFor(queue);
  await deps.queues.createQueue(queue);
  return queue;
}

/** Replaces the list of hosts assigned to a queue. Admin only. */
export async function assignHosts(deps: Deps, actor: Actor, queueId: string, rawHostIds: unknown): Promise<QueueRecord> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertQueueAdmin(actor, queue);
  const { hostIds } = parseInput(z.object({ hostIds: z.array(z.string().min(1)).max(100) }), rawHostIds);
  const next = { ...queue, hostIds: await assertAssignableHosts(deps, queue.organizationId, hostIds), updatedAt: now() };
  await deps.queues.updateQueue(next);
  return next;
}

/** Start (`open`) and stop (`paused`) are for assigned hosts; closing for good is admin only. */
export async function transitionQueue(deps: Deps, actor: Actor, queueId: string, status: QueueStatus): Promise<QueueRecord> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  if (status === 'closed') assertQueueAdmin(actor, queue);
  else assertCanHost(actor, queue);
  // Starting a closed (or closed-for-today) queue again is a reopen, which only admins may do.
  if (status === 'open' && needsReopen(queue)) return await reopenQueue(deps, actor, queueId);
  if (queue.status === 'closed') throw new QueueError(409, 'QUEUE_CLOSED', 'A closed queue cannot be changed.');
  if (status === queue.status) return queue;
  const timestamp = now();
  const next = { ...queue, status, updatedAt: timestamp };
  if (status === 'closed') {
    for (const entry of await deps.queues.listEntries(queueId)) {
      if (isActiveEntry(entry)) {
        await deps.queues.updateEntry({ ...entry, status: 'closed', closedAt: timestamp, closedReason: 'queue_closed' });
      }
    }
  }
  await deps.queues.updateQueue(next);
  return next;
}

/** Closed for good, or admission closed for today: only an admin can open it again. */
function needsReopen(queue: QueueRecord): boolean {
  return queue.status === 'closed' || queue.admissionClosedOn === businessDate(Date.now(), queue.timezone);
}

/**
 * Admin: open a closed (or closed-for-today) queue again, e.g. after closing it by accident.
 * Tickets the close ended stay closed; new customers can join and ticket numbers continue today's sequence.
 */
export async function reopenQueue(deps: Deps, actor: Actor, queueId: string): Promise<QueueRecord> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertCanHost(actor, queue);
  if (!isOrganizationAdmin(actor, queue.organizationId)) {
    throw new QueueError(403, 'REOPEN_ADMIN_ONLY', 'Only an organization admin can reopen a closed queue. Ask an admin to reopen it.');
  }
  if (!needsReopen(queue)) throw new QueueError(409, 'QUEUE_NOT_CLOSED', 'This queue is not closed.');
  const { admissionClosedOn: _cleared, ...rest } = queue;
  const next: QueueRecord = { ...rest, status: 'open', updatedAt: now() };
  await deps.queues.updateQueue(next);
  return next;
}

/** Admin: delete a queue for good, with its whole history. People still in line lose their ticket. */
export async function deleteQueue(deps: Deps, actor: Actor, queueId: string): Promise<void> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertQueueAdmin(actor, queue);
  await deps.queues.deleteQueue(queueId);
}

export async function updateQueue(deps: Deps, actor: Actor, queueId: string, rawChanges: unknown): Promise<QueueRecord> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertCanHost(actor, queue);
  const isAdmin = isOrganizationAdmin(actor, queue.organizationId);
  const changes = parseInput(isAdmin ? AdminSettingsSchema.strict() : HostSettingsSchema.strict(), rawChanges);
  if (queue.status === 'closed') throw new QueueError(409, 'QUEUE_CLOSED', 'A closed queue cannot be changed.');
  const entries = await deps.queues.listEntries(queueId);
  const active = entries.filter(isActiveEntry).length;
  const called = entries.filter((entry) => entry.status === 'called').length;
  if (changes.capacity !== undefined && changes.capacity < active) {
    throw new QueueError(409, 'CAPACITY_TOO_SMALL', `Capacity cannot be below the ${active} people currently in line.`);
  }
  if (changes.serviceSlots !== undefined && changes.serviceSlots < called) {
    throw new QueueError(409, 'SERVICE_SLOTS_TOO_SMALL', 'Staff serving can’t be fewer than the people being served right now.');
  }
  const next = { ...queue, ...changes, updatedAt: now() };
  assertDomainsFor(next);
  await deps.queues.updateQueue(next);
  return next;
}

/** Minutes per customer learned from daily summaries when the store has them, else the configured value. */
async function serviceEstimate(deps: Deps, queue: QueueRecord): Promise<number> {
  return await deps.queues.getServiceEstimate?.(queue.id) ?? queue.averageServiceMinutes;
}

/**
 * Public queues that aren't closed, from active organizations that chose to be found by their code
 * (`publicDirectory`). Queues of other organizations are only reachable through their own link.
 */
async function listDiscoverableQueues(deps: Deps): Promise<QueueRecord[]> {
  const queues = (await deps.queues.listPublicQueues()).filter((queue) => queue.status !== 'closed');
  const organizationIds = [...new Set(queues.map((queue) => queue.organizationId))];
  const listed = new Set<string>();
  for (const organization of await Promise.all(organizationIds.map((id) => deps.organizations.getOrganization(id)))) {
    if (organization?.status === 'active' && publicDirectoryOf(organization)) listed.add(organization.id);
  }
  return queues.filter((queue) => listed.has(queue.organizationId));
}

/** Admins see every queue in their organization; hosts see assigned queues; customers see public open/paused queues of discoverable businesses. */
export async function listQueues(deps: Deps, actor: Actor) {
  let queues: QueueRecord[];
  if (actor.role === 'admin' && actor.organizationId) queues = await deps.queues.listQueuesForOrganization(actor.organizationId);
  else if (actor.role === 'host' && actor.organizationId) queues = await deps.queues.listQueuesForHost(actor.organizationId, actor.id);
  else queues = await listDiscoverableQueues(deps);
  const counts = await deps.queues.countActiveEntries(queues.map((queue) => queue.id));
  const staff = actor.role !== 'customer';
  return Promise.all(queues.map(async (queue) => ({
    ...(staff ? queue : publicQueue(queue)),
    estimatedServiceMinutes: await serviceEstimate(deps, queue),
    waitingCount: counts[queue.id]?.waiting ?? 0,
    calledCount: counts[queue.id]?.called ?? 0
  })));
}

/** Staff get the full line; everyone else gets a summary plus their own ticket. */
export async function getQueueDetail(deps: Deps, actor: Actor, queueId: string) {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  const entries = await deps.queues.listEntries(queueId);
  const waiting = entries.filter((entry) => entry.status === 'waiting').sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  const called = entries.filter((entry) => entry.status === 'called').sort((a, b) => (a.calledAt ?? '').localeCompare(b.calledAt ?? ''));
  const estimatedServiceMinutes = await serviceEstimate(deps, queue);
  if (canHostQueue(actor, queue)) {
    return {
      // averageServiceMinutes stays the configured value (what Settings edits); the estimate is separate.
      queue: { ...queue, estimatedServiceMinutes },
      called,
      waiting: waiting.map((entry, index) => ({ ...entry, position: index + 1 })),
      canAdminister: isOrganizationAdmin(actor, queue.organizationId),
      timing: serviceTiming(entries, estimatedServiceMinutes),
      ratings: ratingSummary(entries),
      serverTime: now()
    };
  }
  // Private queues aren't listed anywhere, but their link works: having the link is the access.
  const mine = entries.find((entry) => entry.customerId === actor.id && isActiveEntry(entry));
  const organization = await deps.organizations.getOrganization(queue.organizationId);
  return {
    queue: { ...publicQueue(queue), customerAccess: queueAccess(queue, organization), allowedEmailDomains: queue.allowedEmailDomains ?? [] },
    organization: { name: organization?.name ?? '', logo: organization?.logo ?? null, brandColor: organization?.brandColor ?? null },
    waitingCount: waiting.length,
    calledCount: called.length,
    /** Minutes per customer: the daily-summary estimate when the store has one, else measured from recent services. */
    minutesPerCustomer: deps.queues.getServiceEstimate ? estimatedServiceMinutes : serviceTiming(entries, queue.averageServiceMinutes).averageMinutes,
    myEntry: mine ? publicEntry(mine, entries) : null,
    serverTime: now()
  };
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

const GuestJoinSchema = z.object({ name: z.string().trim().min(1).max(60) });

/**
 * Who may join depends on the queue's `customerAccess` setting. Guests must send
 * `{ name }`; the route checks their captcha before calling this.
 */
export async function joinQueue(
  deps: Deps, actor: Actor, queueId: string, rawInput: unknown = {}
): Promise<{ entry: QueueEntry; position: number }> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  const access = queueAccess(queue, await deps.organizations.getOrganization(queue.organizationId));
  let customerName = actor.name ?? actor.id;
  if (actor.isGuest) {
    if (access !== 'guest') throw new QueueError(401, 'ACCOUNT_REQUIRED', 'Log in or create an account to join this queue.');
    customerName = parseInput(GuestJoinSchema, rawInput).name;
  } else if ((access === 'verified_account' || access === 'organization_email') && !actor.verifiedEmail) {
    throw new QueueError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email to join this queue. Check your inbox (or spam folder) for the link.');
  }
  if (access === 'organization_email' && !emailMatchesDomains(actor.email, queue.allowedEmailDomains ?? [])) {
    const list = (queue.allowedEmailDomains ?? []).map((domain) => `@${domain}`).join(' or ');
    throw new QueueError(403, 'EMAIL_DOMAIN_NOT_ALLOWED', `This line is only for people with an ${list} email.`);
  }
  if (queue.admissionClosedOn === businessDate(Date.now(), queue.timezone)) throw new QueueError(409, 'ADMISSION_CLOSED', 'Admission is closed for today.');
  if (queue.status !== 'open') throw new QueueError(409, 'QUEUE_NOT_OPEN', 'This queue is not accepting customers right now.');
  if (await deps.queues.findActiveEntry(queueId, actor.id)) {
    throw new QueueError(409, 'ALREADY_JOINED', 'You already have an active ticket in this queue.');
  }
  const entries = await deps.queues.listEntries(queueId);
  if (entries.filter(isActiveEntry).length >= queue.capacity) throw new QueueError(409, 'QUEUE_FULL', 'This queue is at capacity.');
  const date = new Date();
  const sequence = await deps.queues.claimTicketNumber(queueId, dayKey(date, queue.timezone));
  const entry: QueueEntry = {
    id: randomUUID(),
    queueId,
    customerId: actor.id,
    customerName,
    ticketCode: `${dayPrefix(date, queue.timezone)}-${String(sequence).padStart(5, '0')}`,
    status: 'waiting',
    joinedAt: now()
  };
  await deps.queues.createEntry(entry);
  return { entry, position: positionFor([...entries, entry], entry.id) ?? 1 };
}

export async function leaveQueue(deps: Deps, actor: Actor, entryId: string): Promise<QueueEntry> {
  const entry = requireEntry(await deps.queues.getEntry(entryId));
  if (entry.customerId !== actor.id) throw new QueueError(403, 'FORBIDDEN', 'You can only leave your own ticket.');
  if (!isActiveEntry(entry)) return entry;
  const next = { ...entry, status: 'left' as const, leftAt: now() };
  await deps.queues.updateEntry(next);
  return next;
}

// ---------------------------------------------------------------------------
// Ratings: customers rate a finished visit (1-5 stars and an optional comment)
// ---------------------------------------------------------------------------

const RatingInputSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional()
}).strict();

export async function rateService(deps: Deps, actor: Actor, entryId: string, rawInput: unknown): Promise<QueueEntry> {
  const entry = requireEntry(await deps.queues.getEntry(entryId));
  if (entry.customerId !== actor.id) throw new QueueError(403, 'FORBIDDEN', 'You can only rate your own visit.');
  if (entry.status !== 'completed') throw new QueueError(409, 'NOT_COMPLETED', 'You can rate your visit once you’ve been served.');
  const { stars, comment } = parseInput(RatingInputSchema, rawInput);
  const rating: ServiceRating = { stars, ...(comment ? { comment } : {}), ratedAt: now() };
  if (entry.rating || !(await deps.queues.rateEntry(entry.id, rating))) {
    throw new QueueError(409, 'ALREADY_RATED', 'You already rated this visit. Thank you!');
  }
  return { ...entry, rating };
}

export interface RatingSummary {
  average: number | null;
  count: number;
  /** The latest 3 ratings for the host's queue view; the full list is on the ratings page. */
  recent: { ticketCode: string; stars: number; comment?: string; ratedAt: string }[];
}

export function ratingSummary(entries: QueueEntry[]): RatingSummary {
  const rated = entries.filter((e) => e.rating).sort((a, b) => b.rating!.ratedAt.localeCompare(a.rating!.ratedAt));
  const total = rated.reduce((sum, e) => sum + e.rating!.stars, 0);
  return {
    average: rated.length ? Math.round((total / rated.length) * 10) / 10 : null,
    count: rated.length,
    recent: rated.slice(0, 3).map((e) => ({ ticketCode: e.ticketCode, ...e.rating! }))
  };
}

export const RATINGS_PAGE_SIZE = 20;
export const RATING_RANGES = ['today', '7d', '30d', 'all'] as const;
export type RatingRange = (typeof RATING_RANGES)[number];

/** Whether a rating falls in the range; "today" is the queue's business day in its timezone. */
function ratedIn(ratedAt: string, range: RatingRange, timezone: string, nowMs = Date.now()) {
  if (range === 'all') return true;
  if (range === 'today') return businessDate(Date.parse(ratedAt), timezone) === businessDate(nowMs, timezone);
  const days = range === '7d' ? 7 : 30;
  return Date.parse(ratedAt) >= nowMs - days * 24 * 60 * 60 * 1000;
}

const RatingsQuerySchema = z.object({
  range: z.enum(RATING_RANGES).default('all'),
  stars: z.coerce.number().int().min(1).max(5).optional(),
  withComments: z.boolean().default(false),
  page: z.coerce.number().int().min(1).default(1)
});

/** Staff: ratings of one queue, newest first, by date range, stars and/or comments, 20 per page. */
export async function listRatings(deps: Deps, actor: Actor, queueId: string, rawQuery: unknown) {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  if (!canHostQueue(actor, queue)) throw new QueueError(403, 'FORBIDDEN', 'You are not assigned to this queue.');
  const query = parseInput(RatingsQuerySchema, rawQuery);
  const all = (await deps.queues.listEntries(queueId))
    .filter((e) => e.rating && ratedIn(e.rating.ratedAt, query.range, queue.timezone))
    .sort((a, b) => b.rating!.ratedAt.localeCompare(a.rating!.ratedAt));
  const byStars = [1, 2, 3, 4, 5].map((stars) => all.filter((e) => e.rating!.stars === stars).length);
  const matching = all.filter((e) => (!query.stars || e.rating!.stars === query.stars) && (!query.withComments || e.rating!.comment));
  const totalPages = Math.max(1, Math.ceil(matching.length / RATINGS_PAGE_SIZE));
  const page = Math.min(query.page, totalPages);
  return {
    queue: { id: queue.id, name: queue.name },
    summary: { ...ratingSummary(all), byStars },
    filters: { range: query.range, stars: query.stars ?? null, withComments: query.withComments },
    matchingCount: matching.length,
    page,
    totalPages,
    items: matching.slice((page - 1) * RATINGS_PAGE_SIZE, page * RATINGS_PAGE_SIZE).map((e) => ({
      ticketCode: e.ticketCode,
      ...e.rating!
    }))
  };
}

/** Admin: every queue's ratings side by side (last 7 days and all time), to compare services. */
export async function organizationRatings(deps: Deps, actor: Actor) {
  const organizationId = actor.organizationId;
  if (!organizationId || !isOrganizationAdmin(actor, organizationId)) throw new QueueError(403, 'FORBIDDEN', 'Only admins can see every queue’s ratings.');
  const queues = await deps.queues.listQueuesForOrganization(organizationId);
  const rows = await Promise.all(queues.map(async (queue) => {
    const rated = (await deps.queues.listEntries(queue.id)).filter((e) => e.rating);
    const recent = rated.filter((e) => ratedIn(e.rating!.ratedAt, '7d', queue.timezone));
    const { average, count } = ratingSummary(rated);
    const week = ratingSummary(recent);
    return { id: queue.id, name: queue.name, status: queue.status, average, count, weekAverage: week.average, weekCount: week.count };
  }));
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** A customer can read their own ticket; staff of the queue can read any ticket in it. */
export async function getEntry(deps: Deps, actor: Actor, entryId: string) {
  const entry = requireEntry(await deps.queues.getEntry(entryId));
  if (entry.customerId !== actor.id) {
    const queue = requireQueue(await deps.queues.getQueue(entry.queueId));
    if (!canHostQueue(actor, queue)) throw new QueueError(404, 'ENTRY_NOT_FOUND', 'Queue entry not found.');
  }
  return publicEntry(entry, await deps.queues.listEntries(entry.queueId));
}

// ---------------------------------------------------------------------------
// Turn management (assigned hosts and admins)
// ---------------------------------------------------------------------------

/** Calls the next waiting customer (FIFO). Works while started or stopped, so a host can finish the line. */
export async function advanceNext(deps: Deps, actor: Actor, queueId: string): Promise<QueueEntry> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertCanHost(actor, queue);
  if (queue.status === 'closed') throw new QueueError(409, 'QUEUE_CLOSED', 'This queue is closed.');
  const entries = await deps.queues.listEntries(queueId);
  if (entries.filter((entry) => entry.status === 'called').length >= queue.serviceSlots) {
    throw new QueueError(409, 'SERVICE_SLOTS_FULL', 'All staff are busy. Complete or remove someone first, or add staff.');
  }
  const next = entries.filter((entry) => entry.status === 'waiting').sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))[0];
  if (!next) throw new QueueError(409, 'QUEUE_EMPTY', 'There are no waiting customers.');
  const updated: QueueEntry = { ...next, status: 'called', calledAt: now(), handledBy: actor.id };
  await deps.queues.updateEntry(updated);
  return updated;
}

/** Starts timing only once the customer is actually being attended. */
export async function startService(deps: Deps, actor: Actor, entryId: string): Promise<QueueEntry> {
  const entry = requireEntry(await deps.queues.getEntry(entryId));
  assertCanHost(actor, requireQueue(await deps.queues.getQueue(entry.queueId)));
  if (entry.status !== 'called') throw new QueueError(409, 'INVALID_ENTRY_TRANSITION', 'Only called customers can start service.');
  if (entry.serviceStartedAt) return entry;
  const updated = { ...entry, serviceStartedAt: now(), handledBy: actor.id };
  await deps.queues.updateEntry(updated);
  return requireEntry(await deps.queues.getEntry(entryId));
}

// ---------------------------------------------------------------------------
// Service timing (server-authoritative)
// ---------------------------------------------------------------------------

export const TIMING_SAMPLE_WINDOW = 20;
export const TIMING_MIN_SAMPLES = 5;

/**
 * Average minutes per customer from the latest completed services (service start, or the
 * call when serving was never started, to completion). Until there are enough samples it
 * falls back to the queue's configured estimate.
 */
export function serviceTiming(entries: QueueEntry[], initialMinutes: number) {
  const samples = entries
    .filter((entry) => entry.status === 'completed' && entry.completedAt && (entry.serviceStartedAt ?? entry.calledAt))
    .map((entry) => ({
      startedAt: Date.parse(entry.serviceStartedAt ?? entry.calledAt!),
      endedAt: Date.parse(entry.completedAt!)
    }))
    .filter((sample) => Number.isFinite(sample.startedAt) && sample.endedAt > sample.startedAt)
    .sort((a, b) => a.endedAt - b.endedAt)
    .slice(-TIMING_SAMPLE_WINDOW);
  const measured = samples.length >= TIMING_MIN_SAMPLES;
  const averageMinutes = measured
    ? samples.reduce((sum, sample) => sum + (sample.endedAt - sample.startedAt) / 60_000, 0) / samples.length
    : initialMinutes;
  return { averageMinutes, measured, sampleCount: samples.length, completedCount: entries.filter((e) => e.status === 'completed').length };
}

/** Marks a called customer as served. */
export async function completeEntry(deps: Deps, actor: Actor, entryId: string): Promise<QueueEntry> {
  const entry = requireEntry(await deps.queues.getEntry(entryId));
  assertCanHost(actor, requireQueue(await deps.queues.getQueue(entry.queueId)));
  if (entry.status !== 'called') throw new QueueError(409, 'INVALID_ENTRY_TRANSITION', 'Only called customers can be completed.');
  const updated: QueueEntry = { ...entry, status: 'completed', completedAt: now(), handledBy: actor.id };
  await deps.queues.updateEntry(updated);
  return updated;
}

/** Removes a waiting or called customer from the line, recording why. */
export async function removeEntry(deps: Deps, actor: Actor, entryId: string, rawReason: unknown): Promise<QueueEntry> {
  const reason = parseInput(z.enum(['no_show', 'skipped']), rawReason);
  const entry = requireEntry(await deps.queues.getEntry(entryId));
  assertCanHost(actor, requireQueue(await deps.queues.getQueue(entry.queueId)));
  if (!isActiveEntry(entry)) throw new QueueError(409, 'INVALID_ENTRY_TRANSITION', 'Only waiting or called customers can be removed.');
  const timestamp = now();
  const updated: QueueEntry = reason === 'no_show'
    ? { ...entry, status: 'no_show', noShowAt: timestamp, handledBy: actor.id }
    : { ...entry, status: 'skipped', skippedAt: timestamp, handledBy: actor.id };
  await deps.queues.updateEntry(updated);
  return updated;
}

/** Staff-only collection contract; never expose customer identities in summaries. */
export async function getDailySummaries(deps: Deps, actor: Actor, queueId: string) {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertCanHost(actor, queue);
  return await deps.queues.getDailySummaries?.(queueId) ?? [];
}

/** Ends today's admission while keeping all existing tickets available for service. */
export async function closeAdmission(deps: Deps, actor: Actor, queueId: string): Promise<QueueRecord> {
  const queue = requireQueue(await deps.queues.getQueue(queueId));
  assertCanHost(actor, queue);
  if (queue.status === 'closed') throw new QueueError(409, 'QUEUE_CLOSED', 'This queue is permanently closed.');
  const updated = { ...queue, status: 'paused' as const, admissionClosedOn: businessDate(Date.now(), queue.timezone), updatedAt: now() };
  await deps.queues.updateQueue(updated);
  return updated;
}
