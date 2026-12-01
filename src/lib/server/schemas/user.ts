import { z } from 'zod';

export const USER_ROLES = ['admin', 'host', 'customer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const UserRoleSchema = z.enum(USER_ROLES);

/**
 * `role` is a denormalized copy of the user's organization membership role, used for
 * login routing and coarse route guards. The `organizationMembers` collection is the
 * source of truth for which organization a staff user belongs to.
 */
export const userAdditionalFields = {
	role: {
		type: [...USER_ROLES] as ['admin', 'host', 'customer'],
		required: false,
		defaultValue: 'customer',
		input: false
	}
};

export const UserSchema = z.object({
	id: z.string(),
	name: z.string(),
	email: z.email(),
	emailVerified: z.boolean(),
	image: z.string().nullable().optional(),
	createdAt: z.date(),
	updatedAt: z.date(),
	role: UserRoleSchema.default('customer')
});

export type User = z.infer<typeof UserSchema>;

/** Where each role lands after signing in. */
export function homePathFor(role: string | null | undefined): '/admin' | '/host/dashboard' | '/join' {
	if (role === 'admin') return '/admin';
	if (role === 'host') return '/host/dashboard';
	return '/join';
}

/** Accepts only same-site relative paths, to avoid open redirects. */
export function safeRedirectPath(value: string | null | undefined): string | null {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
	return value;
}
