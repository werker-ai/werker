import type {
	Permission,
	PermissionOverride,
	Resource,
	Role,
} from '@werkerai/domain';
import { createAccessControl } from 'better-auth/plugins/access';
import {
	adminAc,
	defaultStatements,
	memberAc,
	ownerAc,
} from 'better-auth/plugins/organization/access';

/**
 * Werker's resources and actions, added to Better Auth's organization
 * statements (organization, member, invitation, team, ac).
 */
const statements = {
	...defaultStatements,
	agent: ['view', 'create', 'update', 'delete', 'run'],
	workflow: ['view', 'create', 'update', 'delete', 'run'],
	run: ['view', 'update', 'delete'],
	connection: ['view', 'create', 'update', 'delete'],
	settings: ['view', 'configure'],
	audit: ['view'],
	billing: ['view', 'configure'],
} as const;

export const access_control = createAccessControl(statements);

/**
 * Each role's permissions, written out rather than computed, so a
 * sensitive permission can be left off a role deliberately.
 */
export const roles = {
	owner: access_control.newRole({
		...ownerAc.statements,
		agent: ['view', 'create', 'update', 'delete', 'run'],
		workflow: ['view', 'create', 'update', 'delete', 'run'],
		run: ['view', 'update', 'delete'],
		connection: ['view', 'create', 'update', 'delete'],
		settings: ['view', 'configure'],
		audit: ['view'],
		billing: ['view', 'configure'],
	}),
	// Everything but changing billing or deleting the workspace.
	admin: access_control.newRole({
		...adminAc.statements,
		agent: ['view', 'create', 'update', 'delete', 'run'],
		workflow: ['view', 'create', 'update', 'delete', 'run'],
		run: ['view', 'update', 'delete'],
		connection: ['view', 'create', 'update', 'delete'],
		settings: ['view', 'configure'],
		audit: ['view'],
		billing: ['view'],
	}),
	// Builds and runs agents and workflows; uses connections.
	member: access_control.newRole({
		...memberAc.statements,
		agent: ['view', 'create', 'update', 'delete', 'run'],
		workflow: ['view', 'create', 'update', 'delete', 'run'],
		run: ['view', 'update'],
		connection: ['view'],
	}),
	viewer: access_control.newRole({
		...memberAc.statements,
		agent: ['view'],
		workflow: ['view'],
		run: ['view'],
	}),
} satisfies Record<Role, ReturnType<typeof access_control.newRole>>;

export function is_role(value: string): value is Role {
	return Object.hasOwn(roles, value);
}

/** Better Auth's `{ resource: [action] }` form of a permission. */
export function permission_request(permission: Permission) {
	const [action, resource] = permission.split(':');

	return { [resource]: [action] };
}

const resources = [
	'member',
	'agent',
	'workflow',
	'run',
	'connection',
	'settings',
	'audit',
	'billing',
] as const satisfies readonly Resource[];

/** Every permission a role can hold, grouped by resource. */
export const permissions: readonly {
	resource: Resource;
	permissions: readonly Permission[];
}[] = resources.map((resource) => ({
	resource,
	permissions: statements[resource].map(
		(action) => `${action}:${resource}` satisfies Permission,
	),
}));

export function is_permission(value: string): value is Permission {
	return permissions.some((group) =>
		group.permissions.some((permission) => permission === value),
	);
}

/** Lowest first. A role can be granted by anyone at or above it. */
const rank: readonly Role[] = ['viewer', 'member', 'admin', 'owner'];

/**
 * Whether a workspace may change this role's permissions. The top role
 * keeps its built-in ones, so a workspace cannot lock itself out.
 */
export function is_overridable(role: Role) {
	return role !== rank.at(-1);
}

/**
 * Whether someone with `actor` may give a person `role`, or change or
 * remove a person who has it: only roles at or below their own, so
 * nobody grants more than they hold.
 */
export function can_grant_role(actor: Role, role: Role) {
	return rank.indexOf(role) <= rank.indexOf(actor);
}

/** Whether a role's built-in list holds a permission. */
export function role_can_by_default(
	role: string,
	permission: Permission,
) {
	if (!is_role(role)) return false;

	return roles[role].authorize(permission_request(permission))
		.success;
}

/**
 * Whether a role holds a permission (no database call): the workspace's
 * override for it if there is one, else the role's built-in list.
 */
export function role_can(
	role: string,
	permission: Permission,
	overrides: readonly PermissionOverride[] = [],
) {
	if (!is_role(role)) return false;

	const override = is_overridable(role)
		? overrides.find((entry) => entry.permission === permission)
		: undefined;

	return override?.allowed ?? role_can_by_default(role, permission);
}
