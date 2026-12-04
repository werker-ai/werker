import type {
	Membership,
	Role,
	WorkspaceMember,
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
	id: string;
	organizationId: string;
	userId: string;
	role: string;
	createdAt: Date;
};

type OrganizationRow = { id: string; name: string };

/** A user's membership row: they have one at most (001_schema.sql). */
async function find_member(auth: Auth, user_id: string) {
	const { adapter } = await auth.$context;

	return adapter.findOne<MemberRow>({
		model: 'member',
		where: [{ field: 'userId', value: user_id }],
	});
}

/** A user's workspace and role as they are now, or null. */
export async function find_membership(
	auth: Auth,
	user_id: string,
): Promise<Membership | null> {
	const { adapter } = await auth.$context;
	const member = await find_member(auth, user_id);

	if (!member || !is_role(member.role)) return null;

	const organization = await adapter.findOne<OrganizationRow>({
		model: 'organization',
		where: [{ field: 'id', value: member.organizationId }],
	});

	return {
		workspace_id: member.organizationId,
		workspace_name: organization?.name ?? '',
		role: member.role,
	};
}

/** The signed-in user and their membership, or null. */
export async function current_user(auth: Auth, headers: Headers) {
	const session = await auth.api.getSession({ headers });

	if (!session) return null;

	return {
		id: session.user.id,
		email: session.user.email,
		/** Above every workspace: sets what the whole instance shares. */
		instance_admin: session.user.role === 'admin',
		membership: await find_membership(auth, session.user.id),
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

/** Validates and hashes a new credential using Better Auth's configured policy. */
export async function hash_new_password(
	auth: Auth,
	password: string,
) {
	const context = await auth.$context;
	const limits = context.password.config;

	if (
		password.length < limits.minPasswordLength ||
		password.length > limits.maxPasswordLength
	) {
		throw new TypeError(
			`A password of ${limits.minPasswordLength} to ${limits.maxPasswordLength} characters is required.`,
		);
	}

	return context.password.hash(password);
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

	const password = await hash_new_password(auth, input.password);

	const user = await context.internalAdapter.createUser(
		{ email, name: email, emailVerified: false },
		{ method: 'admin' },
	);

	await context.internalAdapter.linkAccount({
		userId: user.id,
		providerId: 'credential',
		accountId: user.id,
		password,
	});

	return { user, user_created: true };
}

const member_of = (workspace_id: string, user_id: string) => [
	{ field: 'organizationId', value: workspace_id },
	{ field: 'userId', value: user_id },
];

/** Why someone in another workspace is refused, without naming it. */
const in_use = (email: string) =>
	new TypeError(
		`${email} already has a Werker account. Use another email.`,
	);

/**
 * Adds the person with this email to a workspace, creating their user
 * with the password if they have none. The caller checks the actor may
 * grant the role. Refuses someone who is already a member, here or in
 * another workspace, without saying which.
 */
export async function add_workspace_member(
	auth: Auth,
	input: {
		workspace_id: string;
		email: string;
		password: string;
		role: Role;
	},
) {
	const { user, user_created } = await ensure_user(auth, input);
	const existing = await find_member(auth, user.id);

	if (existing?.organizationId === input.workspace_id) {
		throw new TypeError(`${user.email} is already a member.`);
	}

	if (existing) throw in_use(user.email);

	await auth.api.addMember({
		body: {
			userId: user.id,
			organizationId: input.workspace_id,
			role: input.role,
		},
	});

	return { user_id: user.id, email: user.email, user_created };
}

/** Changes a member's role. The caller checks the actor may. */
export async function set_workspace_member_role(
	auth: Auth,
	workspace_id: string,
	user_id: string,
	role: Role,
) {
	const { adapter } = await auth.$context;

	await adapter.update({
		model: 'member',
		where: member_of(workspace_id, user_id),
		update: { role },
	});
}

/**
 * Removes a member from a workspace. Their user and what they made stay.
 * The caller checks the actor may.
 */
export async function remove_workspace_member(
	auth: Auth,
	workspace_id: string,
	user_id: string,
) {
	const { adapter } = await auth.$context;

	await adapter.delete({
		model: 'member',
		where: member_of(workspace_id, user_id),
	});
}

/**
 * Changes a workspace's name; its slug stays, as operator scripts find it
 * by that. The caller checks the actor may.
 */
export async function set_workspace_name(
	auth: Auth,
	workspace_id: string,
	name: string,
) {
	const { adapter } = await auth.$context;

	await adapter.update({
		model: 'organization',
		where: [{ field: 'id', value: workspace_id }],
		update: { name },
	});
}

/**
 * Operator action: makes sure a user exists, then adds them to the
 * workspace with this slug. A new workspace is created with the user as
 * its owner. An existing membership is left as it is, and someone in
 * another workspace is refused. The first user added to an instance
 * becomes its instance admin.
 */
export async function add_user_to_workspace(
	auth: Auth,
	input: {
		email: string;
		password: string;
		workspace_slug: string;
		role: Role;
	},
) {
	const context = await auth.$context;
	const { user, user_created } = await ensure_user(auth, input);

	const organization = await context.adapter.findOne<OrganizationRow>(
		{
			model: 'organization',
			where: [{ field: 'slug', value: input.workspace_slug }],
		},
	);

	const existing = await find_member(auth, user.id);

	// Before a new workspace is made, so a refusal leaves none behind.
	if (existing && existing.organizationId !== organization?.id) {
		throw in_use(user.email);
	}

	const instance_admin = await claim_instance_admin(auth, user.id);

	if (!organization) {
		const created = await auth.api.createOrganization({
			body: {
				name: input.workspace_slug,
				slug: input.workspace_slug,
				userId: user.id,
			},
		});

		return {
			user_id: user.id,
			workspace_id: created?.id ?? null,
			user_created,
			instance_admin,
			workspace_created: true,
			member_added: true,
			role: 'owner',
		};
	}

	if (existing) {
		return {
			user_id: user.id,
			workspace_id: organization.id,
			user_created,
			instance_admin,
			workspace_created: false,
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
		workspace_id: organization.id,
		user_created,
		instance_admin,
		workspace_created: false,
		member_added: true,
		role: input.role,
	};
}

/**
 * The workspace a sign-in with this email would land in, for recording a
 * failed sign-in. Null when no user has the email or they belong to no
 * workspace.
 */
export async function sign_in_workspace(auth: Auth, email: string) {
	const context = await auth.$context;

	const user = (
		await context.internalAdapter.findUserByEmail(
			email.trim().toLowerCase(),
		)
	)?.user;

	if (!user) return null;

	const member = await find_member(auth, user.id);

	return member
		? { workspace_id: member.organizationId, user_id: user.id }
		: null;
}

type UserRow = { id: string; email: string };

/** A workspace's members with their email and role, oldest first. */
export async function list_workspace_members(
	auth: Auth,
	workspace_id: string,
): Promise<WorkspaceMember[]> {
	const { adapter } = await auth.$context;

	const members = await adapter.findMany<MemberRow>({
		model: 'member',
		where: [{ field: 'organizationId', value: workspace_id }],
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

/** The membership ID of each of a workspace's members, by user ID. */
export async function list_member_ids(
	auth: Auth,
	workspace_id: string,
) {
	const { adapter } = await auth.$context;

	const members = await adapter.findMany<MemberRow>({
		model: 'member',
		where: [{ field: 'organizationId', value: workspace_id }],
	});

	return new Map(members.map((member) => [member.userId, member.id]));
}
