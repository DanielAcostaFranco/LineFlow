import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { UserRole } from './schemas/user';
import { imageProblem } from '../images';
import { brandColorProblem } from '../brand';
import { assertAdmin, parseInput, QueueError, type Actor, type QueueRepository } from './queue-domain';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A person belongs to at most one organization, as either an admin or a host. */
export type MemberRole = 'admin' | 'host';

/**
 * How customers join this organization's queues:
 * - `guest`: name + captcha, no account (the default),
 * - `account`: must be signed in,
 * - `verified_account`: must be signed in with a verified email.
 */
export const CUSTOMER_ACCESS_MODES = ['guest', 'account', 'verified_account'] as const;
export type CustomerAccess = (typeof CUSTOMER_ACCESS_MODES)[number];
export const DEFAULT_CUSTOMER_ACCESS: CustomerAccess = 'guest';

export function customerAccessOf(organization: Pick<OrganizationRecord, 'customerAccess'> | null | undefined): CustomerAccess {
  return organization?.customerAccess ?? DEFAULT_CUSTOMER_ACCESS;
}

/**
 * Whether customers can look up the business by its code and see its public queues.
 * Off by default (and for organizations created before the setting existed): a private company
 * may not want to be discoverable; people still join through a queue's own link or QR.
 */
export function publicDirectoryOf(organization: Pick<OrganizationRecord, 'publicDirectory'> | null | undefined): boolean {
  return organization?.publicDirectory === true;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  /** Short shareable code customers can use to find the organization, when `publicDirectory` is on. */
  publicCode: string;
  /** Missing on older organizations; read it with `publicDirectoryOf` (default off). */
  publicDirectory?: boolean;
  timezone: string;
  /** Missing on organizations created before this setting existed; read it with `customerAccessOf`. */
  customerAccess?: CustomerAccess;
  /** Small square image as a data URL (see `src/lib/images.ts`), or null/missing for none. */
  logo?: string | null;
  /** Hex color for the customer pages (join and ticket), or null/missing for LineFlow green. */
  brandColor?: string | null;
  status: 'active' | 'deactivated';
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberRecord {
  id: string;
  organizationId: string;
  userId: string;
  role: MemberRole;
  status: 'active' | 'revoked';
  addedBy: string;
  createdAt: string;
  updatedAt: string;
  revokedAt?: string;
}

export interface InvitationRecord {
  id: string;
  organizationId: string;
  email: string;
  role: MemberRole;
  /** SHA-256 of the invitation token. The raw token is only returned once, at creation. */
  tokenHash: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
  invitedBy: string;
  expiresAt: string;
  createdAt: string;
  acceptedAt?: string;
  acceptedBy?: string;
  revokedAt?: string;
  declinedAt?: string;
}

export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

/** Thin wrapper over the better-auth user collection. */
export interface UserDirectory {
  findByEmail(email: string): Promise<DirectoryUser | null>;
  findById(id: string): Promise<DirectoryUser | null>;
  setRole(userId: string, role: UserRole): Promise<void>;
}

export interface OrganizationRepository {
  createOrganization(organization: OrganizationRecord): Promise<void>;
  getOrganization(id: string): Promise<OrganizationRecord | null>;
  findOrganizationByCode(publicCode: string): Promise<OrganizationRecord | null>;
  updateOrganization(organization: OrganizationRecord): Promise<void>;
  /** Must reject a second active membership for the same user. */
  createMember(member: MemberRecord): Promise<void>;
  updateMember(member: MemberRecord): Promise<void>;
  getActiveMembership(userId: string): Promise<MemberRecord | null>;
  listActiveMembers(organizationId: string): Promise<MemberRecord[]>;
  createInvitation(invitation: InvitationRecord): Promise<void>;
  updateInvitation(invitation: InvitationRecord): Promise<void>;
  getInvitation(id: string): Promise<InvitationRecord | null>;
  findInvitationByTokenHash(tokenHash: string): Promise<InvitationRecord | null>;
  listPendingInvitations(organizationId: string): Promise<InvitationRecord[]>;
  /** Pending invitations sent to this (normalized) email, from any organization. */
  listPendingInvitationsForEmail(email: string): Promise<InvitationRecord[]>;
}

export interface OrganizationDeps {
  organizations: OrganizationRepository;
  queues: QueueRepository;
  users: UserDirectory;
}

const INVITATION_TTL_DAYS = 7;
const now = () => new Date().toISOString();
const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

const TimezoneSchema = z.string().min(1).refine((timezone) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}, 'must be a valid IANA timezone');

export const CreateOrganizationInputSchema = z.object({
  name: z.string().trim().min(2).max(100),
  timezone: TimezoneSchema.default('America/Denver'),
  customerAccess: z.enum(CUSTOMER_ACCESS_MODES).default(DEFAULT_CUSTOMER_ACCESS)
});

const LogoSchema = z.string().max(250_000).superRefine((value, ctx) => {
  const problem = imageProblem(value);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

const BrandColorSchema = z.string().trim().toLowerCase().superRefine((value, ctx) => {
  const problem = brandColorProblem(value);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

const UpdateOrganizationInputSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  timezone: TimezoneSchema.optional(),
  customerAccess: z.enum(CUSTOMER_ACCESS_MODES).optional(),
  /** Let customers find the business and its public queues with the organization code. */
  publicDirectory: z.boolean().optional(),
  /** A data URL to set the logo, or null to remove it. */
  logo: LogoSchema.nullable().optional(),
  /** A hex color like #1a4fa0, or null to go back to LineFlow green. */
  brandColor: BrandColorSchema.nullable().optional()
}).strict();

const MemberInputSchema = z.object({
  email: z.email().transform(normalizeEmail),
  role: z.enum(['admin', 'host']).default('host')
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function publicCode(): string {
  // No look-alikes (0/O, 1/I, 5/S, 2/Z, 8/B) so codes are easy to read and type.
  const alphabet = 'ACDEFGHJKLMNPQRTUVWXY34679';
  return Array.from(randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join('');
}

async function requireOrganization(deps: OrganizationDeps, organizationId: string): Promise<OrganizationRecord> {
  const organization = await deps.organizations.getOrganization(organizationId);
  if (!organization) throw new QueueError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
  return organization;
}

async function requireMember(deps: OrganizationDeps, organizationId: string, userId: string): Promise<MemberRecord> {
  const member = await deps.organizations.getActiveMembership(userId);
  if (!member || member.organizationId !== organizationId) {
    throw new QueueError(404, 'MEMBER_NOT_FOUND', 'That person is not a member of your organization.');
  }
  return member;
}

async function assertNotLastAdmin(deps: OrganizationDeps, member: MemberRecord): Promise<void> {
  if (member.role !== 'admin') return;
  const admins = (await deps.organizations.listActiveMembers(member.organizationId)).filter((m) => m.role === 'admin');
  if (admins.length <= 1) throw new QueueError(409, 'LAST_ADMIN', 'An organization needs at least one admin.');
}

async function addMembership(
  deps: OrganizationDeps, organizationId: string, userId: string, role: MemberRole, addedBy: string
): Promise<MemberRecord> {
  const timestamp = now();
  const member: MemberRecord = {
    id: randomUUID(), organizationId, userId, role, status: 'active', addedBy, createdAt: timestamp, updatedAt: timestamp
  };
  await deps.organizations.createMember(member);
  await deps.users.setRole(userId, role);
  return member;
}

function invitationView(invitation: InvitationRecord) {
  const { tokenHash: _tokenHash, ...rest } = invitation;
  return rest;
}

// ---------------------------------------------------------------------------
// Organization
// ---------------------------------------------------------------------------

/** "Register a business": a signed-in user without an organization creates one and becomes its admin. */
export async function createOrganization(deps: OrganizationDeps, actor: Actor, rawInput: unknown): Promise<OrganizationRecord> {
  const input = parseInput(CreateOrganizationInputSchema, rawInput);
  if (await deps.organizations.getActiveMembership(actor.id)) {
    throw new QueueError(409, 'ALREADY_IN_ORGANIZATION', 'You already belong to an organization.');
  }
  const timestamp = now();
  const organization: OrganizationRecord = {
    id: randomUUID(), name: input.name, publicCode: publicCode(), publicDirectory: false, timezone: input.timezone,
    customerAccess: input.customerAccess, status: 'active', ownerId: actor.id, createdAt: timestamp, updatedAt: timestamp
  };
  await deps.organizations.createOrganization(organization);
  await addMembership(deps, organization.id, actor.id, 'admin', actor.id);
  return organization;
}

/** Overview for the signed-in staff member. Admins also get members and pending invitations. */
export async function getMyOrganization(deps: OrganizationDeps, actor: Actor) {
  if (!actor.organizationId) throw new QueueError(404, 'NO_ORGANIZATION', 'You do not belong to an organization.');
  const stored = await requireOrganization(deps, actor.organizationId);
  const organization = { ...stored, customerAccess: customerAccessOf(stored), publicDirectory: publicDirectoryOf(stored) };
  const emailVerified = actor.verifiedEmail;
  if (actor.role !== 'admin') return { organization, role: actor.role, emailVerified };
  return {
    organization,
    role: actor.role,
    emailVerified,
    members: await listMembers(deps, actor),
    invitations: (await deps.organizations.listPendingInvitations(organization.id)).map(invitationView)
  };
}

export async function updateOrganization(deps: OrganizationDeps, actor: Actor, rawInput: unknown): Promise<OrganizationRecord> {
  const organizationId = assertAdmin(actor);
  const changes = parseInput(UpdateOrganizationInputSchema, rawInput);
  const organization = await requireOrganization(deps, organizationId);
  const next = { ...organization, ...changes, updatedAt: now() };
  await deps.organizations.updateOrganization(next);
  return next;
}

// ---------------------------------------------------------------------------
// Members (admins and hosts)
// ---------------------------------------------------------------------------

export async function listMembers(deps: OrganizationDeps, actor: Actor) {
  const organizationId = assertAdmin(actor, { write: false });
  const members = await deps.organizations.listActiveMembers(organizationId);
  const organization = await requireOrganization(deps, organizationId);
  return Promise.all(members.map(async (member) => {
    const user = await deps.users.findById(member.userId);
    return {
      userId: member.userId,
      role: member.role,
      name: user?.name ?? '',
      email: user?.email ?? '',
      isOwner: member.userId === organization.ownerId,
      joinedAt: member.createdAt
    };
  }));
}

export async function changeMemberRole(deps: OrganizationDeps, actor: Actor, userId: string, rawInput: unknown) {
  const organizationId = assertAdmin(actor);
  const { role } = parseInput(z.object({ role: z.enum(['admin', 'host']) }), rawInput);
  const member = await requireMember(deps, organizationId, userId);
  if (member.role === role) return member;
  const organization = await requireOrganization(deps, organizationId);
  if (userId === organization.ownerId) throw new QueueError(409, 'OWNER_ROLE_LOCKED', 'The owner must stay an admin. Transfer ownership first.');
  await assertNotLastAdmin(deps, member);
  const next = { ...member, role, updatedAt: now() };
  await deps.organizations.updateMember(next);
  await deps.users.setRole(userId, role);
  return next;
}

/** Removes a host or admin from the organization and unassigns them from every queue. */
export async function removeMember(deps: OrganizationDeps, actor: Actor, userId: string): Promise<void> {
  const organizationId = assertAdmin(actor);
  const member = await requireMember(deps, organizationId, userId);
  const organization = await requireOrganization(deps, organizationId);
  if (userId === organization.ownerId) throw new QueueError(409, 'OWNER_CANNOT_BE_REMOVED', 'The owner can’t be removed. Transfer ownership first.');
  await assertNotLastAdmin(deps, member);
  const timestamp = now();
  await deps.organizations.updateMember({ ...member, status: 'revoked', revokedAt: timestamp, updatedAt: timestamp });
  await deps.queues.removeHostFromQueues(organizationId, userId);
  await deps.users.setRole(userId, 'customer');
}

/**
 * The owner hands the organization to another admin. The previous owner stays an admin and can
 * then change their own role or leave like anyone else.
 */
export async function transferOwnership(deps: OrganizationDeps, actor: Actor, rawInput: unknown) {
  const organizationId = assertAdmin(actor);
  const { userId } = parseInput(z.object({ userId: z.string().min(1) }), rawInput);
  const organization = await requireOrganization(deps, organizationId);
  if (organization.ownerId !== actor.id) {
    throw new QueueError(403, 'OWNER_ONLY', 'Only the current owner can transfer ownership.');
  }
  if (userId === actor.id) throw new QueueError(409, 'ALREADY_OWNER', 'You already own this organization.');
  const next = await requireMember(deps, organizationId, userId);
  if (next.role !== 'admin') {
    throw new QueueError(409, 'OWNER_MUST_BE_ADMIN', 'Make them an admin first, then transfer ownership.');
  }
  const updated = { ...organization, ownerId: userId, updatedAt: now() };
  await deps.organizations.updateOrganization(updated);
  return updated;
}

/**
 * A member (host or admin) leaves the organization on their own. The owner must transfer
 * ownership first; the last admin can't leave.
 */
export async function leaveOrganization(deps: OrganizationDeps, actor: Actor): Promise<void> {
  if (!actor.organizationId) throw new QueueError(404, 'NO_ORGANIZATION', 'You do not belong to an organization.');
  const member = await requireMember(deps, actor.organizationId, actor.id);
  const organization = await requireOrganization(deps, actor.organizationId);
  if (organization.ownerId === actor.id) {
    throw new QueueError(409, 'OWNER_MUST_TRANSFER', 'Transfer ownership to another admin before you leave.');
  }
  await assertNotLastAdmin(deps, member);
  const timestamp = now();
  await deps.organizations.updateMember({ ...member, status: 'revoked', revokedAt: timestamp, updatedAt: timestamp });
  await deps.queues.removeHostFromQueues(actor.organizationId, actor.id);
  await deps.users.setRole(actor.id, 'customer');
}

// ---------------------------------------------------------------------------
// Invitations (the only way to join an organization someone else created)
// ---------------------------------------------------------------------------

/**
 * Creates an invitation and returns the raw token once. Nobody joins until they accept:
 * the invitee opens `/invite/<token>` (signing up first if they have no account yet) or,
 * if they already have an account, accepts it from their Settings page.
 * Re-inviting the same email replaces the previous pending invitation.
 */
export async function createInvitation(deps: OrganizationDeps, actor: Actor, rawInput: unknown) {
  const organizationId = assertAdmin(actor);
  const { email, role } = parseInput(MemberInputSchema, rawInput);
  const user = await deps.users.findByEmail(email);
  if (user) {
    const existing = await deps.organizations.getActiveMembership(user.id);
    if (existing?.organizationId === organizationId) throw new QueueError(409, 'ALREADY_MEMBER', 'That person is already in your organization.');
    if (existing) throw new QueueError(409, 'MEMBER_OF_OTHER_ORGANIZATION', 'That person already belongs to another organization.');
  }
  const timestamp = now();
  for (const pending of await deps.organizations.listPendingInvitations(organizationId)) {
    if (pending.email === email) await deps.organizations.updateInvitation({ ...pending, status: 'revoked', revokedAt: timestamp });
  }
  const token = randomBytes(32).toString('base64url');
  const invitation: InvitationRecord = {
    id: randomUUID(), organizationId, email, role, tokenHash: hashToken(token), status: 'pending', invitedBy: actor.id,
    expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000).toISOString(), createdAt: timestamp
  };
  await deps.organizations.createInvitation(invitation);
  return { invitation: invitationView(invitation), token, acceptPath: `/invite/${token}` };
}

export async function revokeInvitation(deps: OrganizationDeps, actor: Actor, invitationId: string): Promise<void> {
  const organizationId = assertAdmin(actor);
  const invitation = await deps.organizations.getInvitation(invitationId);
  if (!invitation || invitation.organizationId !== organizationId) throw new QueueError(404, 'INVITATION_NOT_FOUND', 'Invitation not found.');
  if (invitation.status !== 'pending') return;
  await deps.organizations.updateInvitation({ ...invitation, status: 'revoked', revokedAt: now() });
}

function assertPending(invitation: InvitationRecord | null): InvitationRecord {
  if (!invitation || invitation.status === 'revoked') throw new QueueError(404, 'INVITATION_NOT_FOUND', 'This invitation is not valid.');
  if (invitation.status === 'accepted') throw new QueueError(409, 'INVITATION_USED', 'This invitation was already used.');
  if (invitation.status === 'declined') throw new QueueError(409, 'INVITATION_DECLINED', 'This invitation was declined. Ask your admin for a new one.');
  if (invitation.expiresAt < now()) throw new QueueError(410, 'INVITATION_EXPIRED', 'This invitation has expired. Ask your admin for a new one.');
  return invitation;
}

async function requirePendingInvitation(deps: OrganizationDeps, token: string): Promise<InvitationRecord> {
  return assertPending(await deps.organizations.findInvitationByTokenHash(hashToken(token)));
}

/**
 * An invitation picked from the signed-in user's own list (by id, without the token). Only
 * the invited email can see or act on it, and only once that email is verified: anyone can
 * sign up with an address they don't own, but only its owner can verify it.
 */
async function requireMyInvitation(deps: OrganizationDeps, actor: Actor, invitationId: string): Promise<InvitationRecord> {
  const invitation = await deps.organizations.getInvitation(invitationId);
  if (!invitation || !actor.verifiedEmail || normalizeEmail(actor.email ?? '') !== invitation.email) {
    throw new QueueError(404, 'INVITATION_NOT_FOUND', 'This invitation is not valid.');
  }
  return assertPending(invitation);
}

function assertEmailMatches(actor: Actor, invitation: InvitationRecord) {
  if (normalizeEmail(actor.email ?? '') !== invitation.email) {
    throw new QueueError(403, 'INVITATION_EMAIL_MISMATCH', `Sign in as ${invitation.email} to accept this invitation.`);
  }
}

async function joinFromInvitation(deps: OrganizationDeps, actor: Actor, invitation: InvitationRecord) {
  if (await deps.organizations.getActiveMembership(actor.id)) {
    throw new QueueError(409, 'ALREADY_IN_ORGANIZATION', 'You already belong to an organization.');
  }
  const member = await addMembership(deps, invitation.organizationId, actor.id, invitation.role, invitation.invitedBy);
  await deps.organizations.updateInvitation({ ...invitation, status: 'accepted', acceptedAt: now(), acceptedBy: actor.id });
  return { organizationId: member.organizationId, role: member.role };
}

/**
 * What the invite page shows before the user accepts. Works signed out too: holding the
 * token (the invite link) is what lets someone see which organization invited them.
 */
export async function previewInvitation(deps: OrganizationDeps, actor: Actor | null, token: string) {
  const invitation = await requirePendingInvitation(deps, token);
  const organization = await requireOrganization(deps, invitation.organizationId);
  return {
    organizationName: organization.name,
    role: invitation.role,
    email: invitation.email,
    expiresAt: invitation.expiresAt,
    emailMatches: actor ? normalizeEmail(actor.email ?? '') === invitation.email : false
  };
}

/** Accepts an invitation. The signed-in user's email must match the invited email. */
export async function acceptInvitation(deps: OrganizationDeps, actor: Actor, token: string) {
  const invitation = await requirePendingInvitation(deps, token);
  assertEmailMatches(actor, invitation);
  return joinFromInvitation(deps, actor, invitation);
}

/**
 * The signed-in user's pending, unexpired invitations (for the Invitations list in Settings).
 * Empty until their email is verified; the emailed link still works before that.
 */
export async function listMyInvitations(deps: OrganizationDeps, actor: Actor) {
  if (!actor.verifiedEmail || !actor.email) return [];
  const timestamp = now();
  const pending = (await deps.organizations.listPendingInvitationsForEmail(normalizeEmail(actor.email)))
    .filter((invitation) => invitation.expiresAt >= timestamp);
  const list = await Promise.all(pending.map(async (invitation) => {
    const organization = await deps.organizations.getOrganization(invitation.organizationId);
    if (!organization || organization.status !== 'active') return null;
    const inviter = await deps.users.findById(invitation.invitedBy);
    return {
      id: invitation.id,
      organizationName: organization.name,
      role: invitation.role,
      invitedByName: inviter?.name || inviter?.email || '',
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt
    };
  }));
  return list.filter((item) => item !== null);
}

/** Accepts one of the signed-in user's own invitations from their Settings page. */
export async function acceptMyInvitation(deps: OrganizationDeps, actor: Actor, invitationId: string) {
  return joinFromInvitation(deps, actor, await requireMyInvitation(deps, actor, invitationId));
}

/** Declines one of the signed-in user's own invitations. The admin can invite them again later. */
export async function declineMyInvitation(deps: OrganizationDeps, actor: Actor, invitationId: string): Promise<void> {
  const invitation = await requireMyInvitation(deps, actor, invitationId);
  await deps.organizations.updateInvitation({ ...invitation, status: 'declined', declinedAt: now() });
}

// ---------------------------------------------------------------------------
// Account deletion
// ---------------------------------------------------------------------------

/**
 * Runs before a user account is deleted:
 * - their waiting/called tickets are released (status `left`),
 * - a host/admin leaves the organization and all queue assignments,
 * - an owner hands the organization to the longest-serving other admin; with no other members
 *   the organization is deactivated and its queues closed; with only hosts left, deletion is
 *   refused until one is promoted to admin.
 */
export async function prepareAccountDeletion(deps: OrganizationDeps, userId: string): Promise<void> {
  const timestamp = now();
  const membership = await deps.organizations.getActiveMembership(userId);
  if (membership) {
    const organization = await requireOrganization(deps, membership.organizationId);
    if (organization.ownerId === userId) {
      const others = (await deps.organizations.listActiveMembers(organization.id)).filter((m) => m.userId !== userId);
      const nextOwner = others.find((m) => m.role === 'admin');
      if (nextOwner) {
        await deps.organizations.updateOrganization({ ...organization, ownerId: nextOwner.userId, updatedAt: timestamp });
      } else if (others.length > 0) {
        throw new QueueError(409, 'OWNER_HAS_TEAM', 'Make one of your hosts an admin first, so someone keeps running your business.');
      } else {
        for (const queue of await deps.queues.listQueuesForOrganization(organization.id)) {
          if (queue.status === 'closed') continue;
          for (const entry of await deps.queues.listEntries(queue.id)) {
            if (entry.status === 'waiting' || entry.status === 'called') {
              await deps.queues.updateEntry({ ...entry, status: 'closed', closedAt: timestamp, closedReason: 'organization_deactivated' });
            }
          }
          await deps.queues.updateQueue({ ...queue, status: 'closed', updatedAt: timestamp });
        }
        await deps.organizations.updateOrganization({ ...organization, status: 'deactivated', updatedAt: timestamp });
      }
    }
    await deps.organizations.updateMember({ ...membership, status: 'revoked', revokedAt: timestamp, updatedAt: timestamp });
    await deps.queues.removeHostFromQueues(membership.organizationId, userId);
  }
  for (const entry of await deps.queues.listActiveEntriesForCustomer(userId)) {
    await deps.queues.updateEntry({ ...entry, status: 'left', leftAt: timestamp });
  }
}

// ---------------------------------------------------------------------------
// Finding a business by its public code (customers)
// ---------------------------------------------------------------------------

/**
 * The business behind an organization code (like "YVYS7W") and its public queues that aren't closed.
 * Private queues are only reachable through their own link, so they are never listed.
 * Businesses that haven't turned on `publicDirectory` answer exactly like an unknown code.
 */
export async function findBusinessByCode(deps: OrganizationDeps, rawCode: string) {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const organization = code.length >= 4 ? await deps.organizations.findOrganizationByCode(code) : null;
  if (!organization || organization.status !== 'active' || !publicDirectoryOf(organization)) {
    throw new QueueError(404, 'BUSINESS_NOT_FOUND', 'No business uses that code. Check it and try again.');
  }
  const queues = (await deps.queues.listQueuesForOrganization(organization.id))
    .filter((queue) => queue.visibility === 'public' && queue.status !== 'closed');
  const counts = await deps.queues.countActiveEntries(queues.map((queue) => queue.id));
  return {
    organization: {
      name: organization.name,
      publicCode: organization.publicCode,
      logo: organization.logo ?? null,
      customerAccess: customerAccessOf(organization)
    },
    queues: queues.map((queue) => ({
      id: queue.id,
      name: queue.name,
      status: queue.status,
      waitingCount: counts[queue.id]?.waiting ?? 0,
      averageServiceMinutes: queue.averageServiceMinutes
    }))
  };
}

