import {
	add_user_to_workspace,
	add_workspace_member,
	can_grant_role,
	create_auth,
	is_overridable,
	is_permission,
	is_role,
	list_workspace_members,
	permissions,
	remove_workspace_member,
	role_can,
	role_can_by_default,
	roles,
	current_user as session_user,
	set_workspace_member_role,
	set_workspace_name,
	sign_in_email,
	sign_in_workspace,
	sign_out,
	type Auth,
	type CookieToSet,
} from '@werkerai/auth';
import {
	create_auth_pool,
	list_role_overrides,
	local_auth_url,
	set_role_override,
	type RoleOverrideRow,
} from '@werkerai/db';
import type {
	Membership,
	Permission,
	PermissionOverride,
	Role,
	RolePermissions,
} from '@werkerai/domain';
import { workspace_name_problem } from '@werkerai/rules';
import type { Database } from '../database.ts';
import { installation_setup } from '../instance/installation.ts';

export {
	add_user_to_workspace,
	is_role,
	sign_in_email,
	sign_in_workspace,
	sign_out,
};

export type { Auth, CookieToSet };

/** A workspace's members; the caller checks the viewer may see them. */
export function list_members(auth: Auth, workspace_id: string) {
	return list_workspace_members(auth, workspace_id);
}

/** Sets up Better Auth on its own pool (role `werker_auth`). */
export function connect_auth(settings: {
	url?: string | undefined;
	secret?: string | undefined;
	base_url?: string | undefined;
	setup_code?: string | undefined;
}) {
	const pool = create_auth_pool(
		settings.url || local_auth_url(process.env.POSTGRES_PORT),
	);

	const auth = create_auth({
		pool,
		secret: settings.secret,
		base_url: settings.base_url,
	});

	return {
		auth,
		pool,
		setup: installation_setup(auth, pool, settings.setup_code),
		close: () => pool.end(),
	};
}

/** Better Auth's HTTP endpoints, mounted at `/api/auth`. */
export function handle_auth_request(auth: Auth, request: Request) {
	return auth.handler(request);
}

/**
 * Whether a membership's role holds a permission, counting the
 * workspace's changes to that role.
 */
export function has_permission(
	membership: Membership | null,
	permission: Permission,
) {
	return (
		membership !== null &&
		role_can(membership.role, permission, membership.overrides)
	);
}

const overrides_for = (
	rows: readonly RoleOverrideRow[],
	role: Role,
): PermissionOverride[] =>
	rows.flatMap((row) =>
		row.role === role && is_permission(row.permission)
			? [{ permission: row.permission, allowed: row.allowed }]
			: [],
	);

/** A membership with its workspace's changes to its role. */
export async function with_overrides(
	db: Database,
	membership: Membership,
): Promise<Membership> {
	return {
		...membership,
		overrides: overrides_for(
			await list_role_overrides(db, membership.workspace_id),
			membership.role,
		),
	};
}

/**
 * The signed-in user and their membership, or null. The membership
 * carries its workspace's changes to its role, so `has_permission` needs
 * no further lookup.
 */
export async function current_user(
	auth: Auth,
	db: Database,
	headers: Headers,
) {
	const user = await session_user(auth, headers);

	if (!user?.membership) return user;

	return {
		...user,
		membership: await with_overrides(db, user.membership),
	};
}

const role_names = Object.keys(roles).filter(is_role);

/**
 * Whether `actor` may switch `permission` for `role`: only with
 * `configure:settings`, never for the top role or their own role, and
 * only a permission they hold themselves, so nobody grants more than
 * they have or locks themselves out.
 */
function can_edit_permission(
	actor: Membership,
	role: Role,
	permission: Permission,
) {
	return (
		has_permission(actor, 'configure:settings') &&
		is_overridable(role) &&
		role !== actor.role &&
		has_permission(actor, permission)
	);
}

/** Why a role's permissions cannot be changed by the actor, if so. */
function why_locked(
	actor: Membership,
	role: Role,
): RolePermissions['locked'] {
	if (!is_overridable(role)) return 'fixed';

	return role === actor.role ? 'own' : null;
}

/**
 * What each role may do in the actor's workspace, by resource, and which
 * of those the actor may change.
 */
export async function list_role_permissions(
	db: Database,
	actor: Membership,
): Promise<{
	resources: typeof permissions;
	roles: RolePermissions[];
}> {
	const rows = await list_role_overrides(db, actor.workspace_id);

	return {
		resources: permissions,
		roles: role_names.map((role) => {
			const overrides = overrides_for(rows, role);

			const cells = permissions
				.flatMap((group) => group.permissions)
				.map((permission) => {
					const allowed = role_can(role, permission, overrides);

					return {
						permission,
						allowed,
						changed:
							allowed !== role_can_by_default(role, permission),
						editable: can_edit_permission(actor, role, permission),
					};
				});

			return {
				role,
				editable: cells.some((cell) => cell.editable),
				locked: why_locked(actor, role),
				changed: cells.some((cell) => cell.changed),
				permissions: cells,
			};
		}),
	};
}

/**
 * Sets whether a role holds a permission in the actor's workspace.
 * Setting it to the role's built-in value removes the workspace's change.
 */
export async function set_role_permission(
	db: Database,
	actor: Membership,
	input: { role: string; permission: string; allowed: boolean },
) {
	const { role, permission, allowed } = input;

	if (!is_role(role) || !is_permission(permission)) {
		throw new TypeError('Unknown role or permission.');
	}

	if (!can_edit_permission(actor, role, permission)) {
		throw new TypeError(
			`You cannot change ${permission} for ${role}.`,
		);
	}

	await set_role_override(
		db,
		actor.workspace_id,
		role,
		permission,
		allowed === role_can_by_default(role, permission)
			? null
			: allowed,
	);
}

/**
 * Puts back the built-in permissions: for one role, or for every role
 * when none is given. Changes the actor may not make are left.
 */
export async function reset_role_permissions(
	db: Database,
	actor: Membership,
	role?: string,
) {
	const rows = await list_role_overrides(db, actor.workspace_id);

	for (const row of rows) {
		if (role !== undefined && row.role !== role) continue;

		if (!is_role(row.role) || !is_permission(row.permission))
			continue;

		if (!can_edit_permission(actor, row.role, row.permission))
			continue;
		await set_role_override(
			db,
			actor.workspace_id,
			row.role,
			row.permission,
			null,
		);
	}
}

/** The roles the actor may give someone, highest first. */
export function grantable_roles(actor: Membership) {
	return role_names.filter((role) =>
		can_grant_role(actor.role, role),
	);
}

/**
 * Adds the person with this email to the actor's workspace. Someone with
 * no Werker user yet gets one with the password; an existing user's
 * password is left as it is, and one in another workspace is refused.
 */
export async function add_member(
	auth: Auth,
	actor: Membership,
	input: { email: string; password: string; role: string },
) {
	const email = input.email.trim();

	if (!/^[^@\s]+@[^@\s]+$/.test(email)) {
		throw new TypeError('Enter an email address.');
	}

	if (
		!has_permission(actor, 'create:member') ||
		!is_role(input.role) ||
		!can_grant_role(actor.role, input.role)
	) {
		throw new TypeError(`You cannot add a member as ${input.role}.`);
	}

	return add_workspace_member(auth, {
		workspace_id: actor.workspace_id,
		email,
		password: input.password,
		role: input.role,
	});
}

/**
 * The member the actor is about to change. Nobody changes themselves
 * (so a workspace always keeps an owner: only an owner can change one),
 * or someone whose role is above their own.
 */
export async function member_to_change(
	auth: Auth,
	actor: Membership,
	actor_user_id: string,
	user_id: string,
	permission: Permission,
) {
	const member = (
		await list_workspace_members(auth, actor.workspace_id)
	).find((candidate) => candidate.user_id === user_id);

	if (!member) throw new TypeError('No such member.');

	if (user_id === actor_user_id) {
		throw new TypeError('You cannot change your own membership.');
	}

	if (
		!has_permission(actor, permission) ||
		!can_grant_role(actor.role, member.role)
	) {
		throw new TypeError(`You cannot change ${member.email}.`);
	}

	return member;
}

/** Changes a member's role in the actor's workspace. */
export async function change_member_role(
	auth: Auth,
	actor: Membership,
	actor_user_id: string,
	input: { user_id: string; role: string },
) {
	const member = await member_to_change(
		auth,
		actor,
		actor_user_id,
		input.user_id,
		'update:member',
	);

	if (
		!is_role(input.role) ||
		!can_grant_role(actor.role, input.role)
	) {
		throw new TypeError(
			`You cannot make ${member.email} ${input.role}.`,
		);
	}

	await set_workspace_member_role(
		auth,
		actor.workspace_id,
		member.user_id,
		input.role,
	);
}

/** Removes a member from the actor's workspace. Their user stays. */
export async function remove_member(
	auth: Auth,
	actor: Membership,
	actor_user_id: string,
	user_id: string,
) {
	const member = await member_to_change(
		auth,
		actor,
		actor_user_id,
		user_id,
		'delete:member',
	);

	await remove_workspace_member(
		auth,
		actor.workspace_id,
		member.user_id,
	);
}

/** Changes the name of the actor's workspace; gives the saved name. */
export async function rename_workspace(
	auth: Auth,
	actor: Membership,
	name: string,
) {
	if (!has_permission(actor, 'configure:settings')) {
		throw new TypeError('You cannot change the name.');
	}

	const problem = workspace_name_problem(name);

	if (problem) throw new TypeError(problem);

	const saved = name.trim();

	await set_workspace_name(auth, actor.workspace_id, saved);

	return saved;
}
