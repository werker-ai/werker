import { require_permission } from '#lib/server/access.js';
import { has_permission } from '@werkerai/core';
import type {
	Action,
	Permission,
	Resource,
	Role,
} from '@werkerai/domain';
import type { PageServerLoad } from './$types';

const roles: Role[] = ['owner', 'admin', 'member', 'viewer'];
const resources: Resource[] = [
	'agent',
	'workflow',
	'run',
	'connection',
	'settings',
	'audit',
	'billing',
];
const actions: Action[] = [
	'view',
	'create',
	'update',
	'delete',
	'run',
	'configure',
];

export const load: PageServerLoad = (event) => {
	const membership = require_permission(event, 'configure:settings');
	// What each role may do with each resource, for display.
	const matrix = resources.map((resource) => ({
		resource,
		roles: roles.map((role) => ({
			role,
			actions: actions.filter((action) =>
				has_permission(
					{ ...membership, role },
					`${action}:${resource}` satisfies Permission,
				),
			),
		})),
	}));
	return { roles, matrix };
};
