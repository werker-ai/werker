import { require_permission } from '#lib/server/access.js';
import { auth, db } from '#lib/server/db.js';
import { getRequestEvent, query } from '$app/server';
import {
	has_permission,
	list_members,
	list_tenant_connections,
} from '@werkerai/core';
import type {
	Action,
	Permission,
	Resource,
	Role,
} from '@werkerai/domain';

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

const admin_membership = () =>
	require_permission(getRequestEvent(), 'configure:settings', {
		redirect_to_sign_in: false,
	});

/** What each role may do with each resource, for display. */
export const get_permission_matrix = query(() => {
	const membership = admin_membership();
	return {
		roles,
		matrix: resources.map((resource) => ({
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
		})),
	};
});

/** Members of the active tenant, oldest first. */
export const get_members = query(() => {
	const membership = admin_membership();
	return list_members(auth(), membership.tenant_id);
});

/** Model provider connections of the active tenant (no secrets). */
export const get_connections = query(() => {
	const membership = require_permission(
		getRequestEvent(),
		'view:connection',
		{ redirect_to_sign_in: false },
	);
	return list_tenant_connections(db, membership.tenant_id);
});
