import { beforeEach, describe, expect, it } from 'vitest';
import { imageProblem } from '../images';
import { assertValidProfileUpdate } from './auth/profile-policy';
import { changeMemberRole, createOrganization, getMyOrganization, prepareAccountDeletion, updateOrganization } from './organization-domain';
import { inviteAndAccept } from './testing/invite-and-accept';
import { createQueue, getQueueDetail, joinQueue, transitionQueue } from './queue-domain';
import { createMemoryDeps } from './testing/memory-stores';

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('image validation', () => {
	it('accepts small PNG/JPEG/WebP data URLs only', () => {
		expect(imageProblem(tinyPng)).toBeNull();
		expect(imageProblem('data:image/webp;base64,AAAA')).toBeNull();
		expect(imageProblem('data:image/svg+xml;base64,AAAA')).toMatch(/PNG, JPEG or WebP/);
		expect(imageProblem('https://example.com/a.png')).toMatch(/PNG, JPEG or WebP/);
		expect(imageProblem(`data:image/png;base64,${'A'.repeat(220_000)}`)).toMatch(/too large/);
	});

	it('guards profile updates on the server', () => {
		expect(() => assertValidProfileUpdate('/update-user', { image: tinyPng, name: 'Ana' })).not.toThrow();
		expect(() => assertValidProfileUpdate('/update-user', { image: null })).not.toThrow();
		expect(() => assertValidProfileUpdate('/update-user', { image: 'javascript:alert(1)' })).toThrow();
		expect(() => assertValidProfileUpdate('/update-user', { name: '   ' })).toThrow();
		expect(() => assertValidProfileUpdate('/sign-in/email', { image: 'anything' })).not.toThrow();
	});
});

let world: ReturnType<typeof createMemoryDeps>;
const actor = (id: string) => world.actorFor(id);

beforeEach(async () => {
	world = createMemoryDeps();
	for (const id of ['ana', 'bo', 'hal', 'cam']) world.addUser(id);
	await createOrganization(world.deps, await actor('ana'), { name: 'Student Services' });
});

describe('business logo', () => {
	it('lets an admin set and remove the logo, and rejects bad images', async () => {
		await updateOrganization(world.deps, await actor('ana'), { logo: tinyPng });
		expect((await getMyOrganization(world.deps, await actor('ana'))).organization.logo).toBe(tinyPng);
		await updateOrganization(world.deps, await actor('ana'), { logo: null });
		expect((await getMyOrganization(world.deps, await actor('ana'))).organization.logo).toBeNull();
		await expect(updateOrganization(world.deps, await actor('ana'), { logo: 'data:image/gif;base64,AAAA' }))
			.rejects.toMatchObject({ code: 'INVALID_INPUT' });
	});

	it('is admin-only', async () => {
		await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com' });
		await expect(updateOrganization(world.deps, await actor('hal'), { logo: tinyPng })).rejects.toMatchObject({ status: 403 });
	});
});

describe('business name', () => {
	it('lets an admin rename the business and keeps its code', async () => {
		const before = (await getMyOrganization(world.deps, await actor('ana'))).organization;
		await updateOrganization(world.deps, await actor('ana'), { name: '  Campus Services  ' });
		const after = (await getMyOrganization(world.deps, await actor('ana'))).organization;
		expect(after.name).toBe('Campus Services');
		expect(after.publicCode).toBe(before.publicCode);
	});

	it('rejects names that are too short, and hosts', async () => {
		await expect(updateOrganization(world.deps, await actor('ana'), { name: 'A' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com' });
		await expect(updateOrganization(world.deps, await actor('hal'), { name: 'Hal’s place' })).rejects.toMatchObject({ status: 403 });
	});
});

describe('brand color', () => {
	it('lets an admin set a readable color, shows it to customers and can reset it', async () => {
		await updateOrganization(world.deps, await actor('ana'), { brandColor: '#1A4FA0' });
		expect((await getMyOrganization(world.deps, await actor('ana'))).organization.brandColor).toBe('#1a4fa0');
		const queue = await createQueue(world.deps, await actor('ana'), { name: 'Front desk', capacity: 5 });
		await transitionQueue(world.deps, await actor('ana'), queue.id, 'open');
		const view = await getQueueDetail(world.deps, await world.actorFor('cam'), queue.id);
		expect('organization' in view && view.organization?.brandColor).toBe('#1a4fa0');
		await updateOrganization(world.deps, await actor('ana'), { brandColor: null });
		expect((await getMyOrganization(world.deps, await actor('ana'))).organization.brandColor).toBeNull();
	});

	it('rejects colors too light for white button text', async () => {
		await expect(updateOrganization(world.deps, await actor('ana'), { brandColor: '#ffee00' }))
			.rejects.toMatchObject({ code: 'INVALID_INPUT' });
	});
});

describe('account deletion', () => {
	it('releases a customer’s active tickets', async () => {
		const queue = await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 5 });
		await transitionQueue(world.deps, await actor('ana'), queue.id, 'open');
		const { entry } = await joinQueue(world.deps, await actor('cam'), queue.id);
		await prepareAccountDeletion(world.deps, 'cam');
		expect(world.entries.get(entry.id)).toMatchObject({ status: 'left' });
	});

	it('removes a host from the organization and its queues', async () => {
		await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com' });
		const queue = await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 5, hostIds: ['hal'] });
		await prepareAccountDeletion(world.deps, 'hal');
		expect(await world.deps.organizations.getActiveMembership('hal')).toBeNull();
		expect((await world.deps.queues.getQueue(queue.id))?.hostIds).toEqual([]);
	});

	it('hands ownership to another admin', async () => {
		await inviteAndAccept(world.deps, await actor('ana'), { email: 'bo@example.com', role: 'admin' });
		await prepareAccountDeletion(world.deps, 'ana');
		const overview = await getMyOrganization(world.deps, await actor('bo'));
		expect(overview.organization).toMatchObject({ ownerId: 'bo', status: 'active' });
	});

	it('refuses while only hosts would remain', async () => {
		await inviteAndAccept(world.deps, await actor('ana'), { email: 'hal@example.com' });
		await expect(prepareAccountDeletion(world.deps, 'ana')).rejects.toMatchObject({ code: 'OWNER_HAS_TEAM' });
		expect(await world.deps.organizations.getActiveMembership('ana')).not.toBeNull();
		await changeMemberRole(world.deps, await actor('ana'), 'hal', { role: 'admin' });
		await prepareAccountDeletion(world.deps, 'ana');
	});

	it('closes the business and its queues when the owner is alone', async () => {
		const queue = await createQueue(world.deps, await actor('ana'), { name: 'Advising', capacity: 5 });
		await transitionQueue(world.deps, await actor('ana'), queue.id, 'open');
		const { entry } = await joinQueue(world.deps, await actor('cam'), queue.id);
		const orgId = (await actor('ana')).organizationId!;
		await prepareAccountDeletion(world.deps, 'ana');
		expect((await world.deps.queues.getQueue(queue.id))?.status).toBe('closed');
		expect(world.entries.get(entry.id)).toMatchObject({ status: 'closed', closedReason: 'organization_deactivated' });
		expect((await world.deps.organizations.getOrganization(orgId))?.status).toBe('deactivated');
	});
});
