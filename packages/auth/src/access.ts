import type { Permission, Role } from '@werkerai/domain';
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
	// Everything but changing billing or deleting the tenant.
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
	const [action, resource] = permission.split(':') as [
		string,
		string,
	];

	return { [resource]: [action] };
}

/** Whether a role holds a permission (no database call). */
export function role_can(role: string, permission: Permission) {
	if (!is_role(role)) return false;

	return roles[role].authorize(permission_request(permission))
		.success;
}
