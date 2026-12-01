/** Loads the signed-in user's active organization membership (if any). */
export async function getMembership(userId: string): Promise<App.Locals['membership']> {
	const { deps } = await import('./queue-repository');
	const member = await deps.organizations.getActiveMembership(userId);
	return member ? { organizationId: member.organizationId, role: member.role } : null;
}
