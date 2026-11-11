import { get_run_models } from '#lib/runs.remote.js';
import {
	require_instance_admin,
	require_permission,
} from '#lib/server/access.js';
import { auth, db } from '#lib/server/db.js';
import { command, getRequestEvent, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	allow_all_models as core_allow_all_models,
	check_models as core_check_models,
	set_allowed_models as core_set_allowed_models,
	get_instance_settings,
	get_usage_overview,
	has_permission,
	list_members,
	list_tenant_connections,
	list_tenant_models,
	update_instance_settings,
} from '@werkerai/core';
import type {
	Action,
	Permission,
	Resource,
	Role,
} from '@werkerai/domain';
import * as v from 'valibot';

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

/**
 * What the tenant's runs spent over the last 30 days: per day in the
 * viewer's `time_zone`, per model, and the runs that spent most.
 */
export const get_usage = query(
	v.pipe(v.string(), v.maxLength(64)),
	(time_zone) => {
		const membership = admin_membership();

		return get_usage_overview(db, membership.tenant_id, time_zone);
	},
);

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

const model_admin = () =>
	require_permission(getRequestEvent(), 'update:connection', {
		redirect_to_sign_in: false,
	});

/** A use case's TypeError is the caller's mistake: a 400 with its message. */
async function checked<T>(work: () => Promise<T>) {
	try {
		return await work();
	} catch (failure) {
		if (failure instanceof TypeError) error(400, failure.message);
		throw failure;
	}
}

/**
 * Every chat model the tenant's connections offer, whether its key can
 * use it, and whether the tenant allows it; with each connection's
 * last check.
 */
export const get_models = query(() => {
	const membership = require_permission(
		getRequestEvent(),
		'view:connection',
		{ redirect_to_sign_in: false },
	);

	return list_tenant_models(db, membership.tenant_id);
});

/** Allows only these models in the tenant. */
export const set_allowed_models = command(
	v.array(v.string()),
	async (model_ids) => {
		const membership = model_admin();
		await checked(() =>
			core_set_allowed_models(db, membership.tenant_id, model_ids),
		);
		void get_models().refresh();
		void get_run_models().refresh();
	},
);

/** Allows every available model again. */
export const allow_all_models = command(async () => {
	const membership = model_admin();
	await core_allow_all_models(db, membership.tenant_id);
	void get_models().refresh();
	void get_run_models().refresh();
});

/**
 * Asks workers to check the tenant's models with each provider. The
 * check runs in a worker (it holds the keys); the page re-reads the
 * results when the admin refreshes them.
 */
export const check_models = command(async () => {
	const membership = model_admin();
	await core_check_models(db, membership.tenant_id);
});

const instance_admin = () =>
	require_instance_admin(getRequestEvent());

/** The instance's settings and its sandbox host's last check. */
export const get_instance = query(() => {
	instance_admin();

	return get_instance_settings(db);
});

const count = v.nullable(
	v.pipe(v.number(), v.integer(), v.minValue(1)),
);

/** Saves the instance's run and sandbox settings. */
export const save_instance = command(
	v.object({
		worker_concurrency: v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
		),
		default_tenant_run_limit: count,
		sandbox_host: v.nullable(v.string()),
		sandbox_image: v.string(),
		sandbox_memory_mb: count,
		sandbox_cpus: v.nullable(v.pipe(v.number(), v.minValue(0.1))),
		sandbox_pids_limit: count,
		sandbox_max_running: count,
		sandbox_stop_waiting: v.boolean(),
		sandbox_network: v.picklist(['none', 'gateway']),
		sandbox_allowed_hosts: v.array(v.string()),
	}),
	async (change) => {
		instance_admin();
		await checked(() => update_instance_settings(db, change));
		void get_instance().refresh();
	},
);
