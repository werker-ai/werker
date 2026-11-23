import type {
	Membership,
	Role,
	TenantMember,
} from '@werkerai/domain';
import { APIError } from 'better-auth/api';
import {
	parseSetCookieHeader,
	toCookieOptions,
} from 'better-auth/cookies';
import { is_role } from './access.ts';
import type { Auth } from './auth.ts';

/** A cookie Better Auth wants set, for the web app's cookie API. */
export type CookieToSet = {
	name: string;
	value: string;
	options: ReturnType<typeof toCookieOptions> & { path: string };
};

function cookies_from(headers: Headers): CookieToSet[] {
	const set_cookie = headers.get('set-cookie');

	if (!set_cookie) return [];

	return [...parseSetCookieHeader(set_cookie)].map(
		([name, attributes]) => ({
			name,
			value: attributes.value,
			options: {
				...toCookieOptions(attributes),
				path: attributes.path || '/',
			},
		}),
	);
}

/**
 * Signs in with email and password. Returns the session cookies to
 * set, or null when the email and password do not match.
 */
export async function sign_in_email(
	auth: Auth,
	request_headers: Headers,
	input: { email: string; password: string },
) {
	try {
		const { headers } = await auth.api.signInEmail({
			body: { email: input.email, password: input.password },
			headers: request_headers,
			returnHeaders: true,
		});

		return cookies_from(headers);
	} catch (failure) {
		if (failure instanceof APIError) return null;
		throw failure;
	}
}

/** Ends the session; returns the cookies that clear it. */
export async function sign_out(auth: Auth, request_headers: Headers) {
	try {
		const { headers } = await auth.api.signOut({
			headers: request_headers,
			returnHeaders: true,
		});

		return cookies_from(headers);
	} catch (failure) {
		if (failure instanceof APIError) return [];
		throw failure;
	}
}

type MemberRow = {
	organizationId: string;
	userId: string;
	role: string;
	createdAt: Date;
};

type OrganizationRow = { id: string; name: string };

/** The signed-in user, their active tenant and memberships, or null. */
export async function current_user(auth: Auth, headers: Headers) {
	const session = await auth.api.getSession({ headers });

	if (!session) return null;
	const { adapter } = await auth.$context;

	const members = await adapter.findMany<MemberRow>({
		model: 'member',
		where: [{ field: 'userId', value: session.user.id }],
		sortBy: { field: 'createdAt', direction: 'asc' },
	});

	const organizations = members.length
		? await adapter.findMany<OrganizationRow>({
				model: 'organization',
				where: [
					{
						field: 'id',
						operator: 'in',
						value: members.map((member) => member.organizationId),
					},
				],
			})
		: [];

	const names = new Map(
		organizations.map((organization) => [
			organization.id,
			organization.name,
		]),
	);

	const memberships: Membership[] = members.flatMap((member) =>
		is_role(member.role)
			? [
					{
						tenant_id: member.organizationId,
						tenant_name: names.get(member.organizationId) ?? '',
						role: member.role,
					},
				]
			: [],
	);

	return {
		id: session.user.id,
		email: session.user.email,
		/** Above every tenant: sets what the whole instance shares. */
		instance_admin: session.user.role === 'admin',
		active_tenant_id: session.session.activeOrganizationId ?? null,
		memberships,
	};
}

/**
 * Makes the user an instance admin when the instance has none: the
 * first user added (whoever installed Werker) runs the instance.
 * Returns whether the user is one.
 */
async function claim_instance_admin(auth: Auth, user_id: string) {
	const { adapter } = await auth.$context;

	const admins = await adapter.findMany<{ id: string }>({
		model: 'user',
		where: [{ field: 'role', value: 'admin' }],
		limit: 1,
	});

	if (admins[0]) return admins[0].id === user_id;
	await adapter.update({
		model: 'user',
		where: [{ field: 'id', value: user_id }],
		update: { role: 'admin' },
	});

	return true;
}

/**
 * The user with this email, created with the password if there is
 * none. An existing user's password is left as it is.
 */
async function ensure_user(
	auth: Auth,
	input: { email: string; password: string },
) {
	const context = await auth.$context;
	const email = input.email.trim().toLowerCase();

	const existing = (
		await context.internalAdapter.findUserByEmail(email)
	)?.user;

	if (existing) return { user: existing, user_created: false };

	const limits = context.password.config;

	if (
		input.password.length < limits.minPasswordLength ||
		input.password.length > limits.maxPasswordLength
	) {
		throw new TypeError(
			`A password of ${limits.minPasswordLength} to ${limits.maxPasswordLength} characters is required.`,
		);
	}

	const user = await context.internalAdapter.createUser(
		{ email, name: email, emailVerified: false },
		{ method: 'admin' },
	);

	await context.internalAdapter.linkAccount({
		userId: user.id,
		providerId: 'credential',
		accountId: user.id,
		password: await context.password.hash(input.password),
	});

	return { user, user_created: true };
}

const member_of = (tenant_id: string, user_id: string) => [
	{ field: 'organizationId', value: tenant_id },
	{ field: 'userId', value: user_id },
];

/**
 * Adds the person with this email to a tenant, creating their user
 * with the password if they have none. The caller checks the actor may
 * grant the role. Refuses someone who is already a member.
 */
export async function add_tenant_member(
	auth: Auth,
	input: {
		tenant_id: string;
		email: string;
		password: string;
		role: Role;
	},
) {
	const { adapter } = await auth.$context;
	const { user, user_created } = await ensure_user(auth, input);

	const existing = await adapter.findOne<MemberRow>({
		model: 'member',
		where: member_of(input.tenant_id, user.id),
	});

	if (existing) {
		throw new TypeError(`${user.email} is already a member.`);
	}

	await auth.api.addMember({
		body: {
			userId: user.id,
			organizationId: input.tenant_id,
			role: input.role,
		},
	});

	return { user_id: user.id, email: user.email, user_created };
}

/** Changes a member's role. The caller checks the actor may. */
export async function set_tenant_member_role(
	auth: Auth,
	tenant_id: string,
	user_id: string,
	role: Role,
) {
	const { adapter } = await auth.$context;

	await adapter.update({
		model: 'member',
		where: member_of(tenant_id, user_id),
		update: { role },
	});
}

/**
 * Removes a member from a tenant. Their user and what they made stay.
 * The caller checks the actor may.
 */
export async function remove_tenant_member(
	auth: Auth,
	tenant_id: string,
	user_id: string,
) {
	const { adapter } = await auth.$context;

	await adapter.delete({
		model: 'member',
		where: member_of(tenant_id, user_id),
	});
}

/**
 * Operator action: makes sure a user exists, then adds them to the
 * tenant with this slug. A new tenant is created with the user as its
 * owner. An existing membership is left as it is. The first user added
 * to an instance becomes its instance admin.
 */
export async function add_user_to_tenant(
	auth: Auth,
	input: {
		email: string;
		password: string;
		tenant_slug: string;
		role: Role;
	},
) {
	const context = await auth.$context;
	const { user, user_created } = await ensure_user(auth, input);
	const instance_admin = await claim_instance_admin(auth, user.id);

	const organization = await context.adapter.findOne<OrganizationRow>(
		{
			model: 'organization',
			where: [{ field: 'slug', value: input.tenant_slug }],
		},
	);

	if (!organization) {
		const created = await auth.api.createOrganization({
			body: {
				name: input.tenant_slug,
				slug: input.tenant_slug,
				userId: user.id,
			},
		});

		return {
			user_id: user.id,
			tenant_id: created?.id ?? null,
			user_created,
			instance_admin,
			tenant_created: true,
			member_added: true,
			role: 'owner',
		};
	}

	const existing = await context.adapter.findOne<MemberRow>({
		model: 'member',
		where: member_of(organization.id, user.id),
	});

	if (existing) {
		return {
			user_id: user.id,
			tenant_id: organization.id,
			user_created,
			instance_admin,
			tenant_created: false,
			member_added: false,
			role: existing.role,
		};
	}

	await auth.api.addMember({
		body: {
			userId: user.id,
			organizationId: organization.id,
			role: input.role,
		},
	});

	return {
		user_id: user.id,
		tenant_id: organization.id,
		user_created,
		instance_admin,
		tenant_created: false,
		member_added: true,
		role: input.role,
	};
}

/**
 * The tenant a sign-in with this email would land in (the user's
 * oldest membership), for recording a failed sign-in. Null when no
 * user has the email or they belong to no tenant.
 */
export async function sign_in_tenant(auth: Auth, email: string) {
	const context = await auth.$context;

	const user = (
		await context.internalAdapter.findUserByEmail(
			email.trim().toLowerCase(),
		)
	)?.user;

	if (!user) return null;

	const members = await context.adapter.findMany<MemberRow>({
		model: 'member',
		where: [{ field: 'userId', value: user.id }],
		sortBy: { field: 'createdAt', direction: 'asc' },
		limit: 1,
	});

	const tenant_id = members[0]?.organizationId;

	return tenant_id ? { tenant_id, user_id: user.id } : null;
}

type UserRow = { id: string; email: string };

/** A tenant's members with their email and role, oldest first. */
export async function list_tenant_members(
	auth: Auth,
	tenant_id: string,
): Promise<TenantMember[]> {
	const { adapter } = await auth.$context;

	const members = await adapter.findMany<MemberRow>({
		model: 'member',
		where: [{ field: 'organizationId', value: tenant_id }],
		sortBy: { field: 'createdAt', direction: 'asc' },
	});

	if (!members.length) return [];

	const users = await adapter.findMany<UserRow>({
		model: 'user',
		where: [
			{
				field: 'id',
				operator: 'in',
				value: members.map((member) => member.userId),
			},
		],
	});

	const emails = new Map(users.map((user) => [user.id, user.email]));

	return members.flatMap((member) =>
		is_role(member.role)
			? [
					{
						user_id: member.userId,
						email: emails.get(member.userId) ?? '',
						role: member.role,
						joined_at: new Date(member.createdAt).toISOString(),
					},
				]
			: [],
	);
}

/**
 * Makes one of the signed-in user's tenants the session's active one.
 * Returns the cookies to set, or null when the user is not a member.
 */
export async function set_active_tenant(
	auth: Auth,
	request_headers: Headers,
	tenant_id: string,
) {
	try {
		const { headers } = await auth.api.setActiveOrganization({
			body: { organizationId: tenant_id },
			headers: request_headers,
			returnHeaders: true,
		});

		return cookies_from(headers);
	} catch (failure) {
		if (failure instanceof APIError) return null;
		throw failure;
	}
}
