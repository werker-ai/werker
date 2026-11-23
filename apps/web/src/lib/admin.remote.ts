import { get_run_models } from '#lib/runs.remote.js';
import {
	require_instance_admin,
	require_permission,
} from '#lib/server/access.js';
import { auth, db } from '#lib/server/db.js';
import {
	WERKER_SEAL_PUBLIC_KEY,
	WERKER_SECRET_KEY,
} from '$app/env/private';
import { command, getRequestEvent, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	change_member_role,
	add_member as core_add_member,
	allow_all_models as core_allow_all_models,
	check_models as core_check_models,
	remove_member as core_remove_member,
	reset_role_permissions as core_reset_role_permissions,
	set_allowed_models as core_set_allowed_models,
	set_role_permission as core_set_role_permission,
	get_instance_settings,
	read_seal_key,
	set_sandbox_key,
	get_usage_overview,
	grantable_roles,
	has_permission,
	list_members,
	list_role_permissions,
	list_tenant_connections,
	list_tenant_models,
	update_instance_settings,
} from '@werkerai/core';
import { sandbox_adapter_names } from '@werkerai/domain';
import * as v from 'valibot';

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
 * What each role may do with each resource in this tenant, and which
 * of those the viewer may change.
 */
export const get_permission_matrix = query(() =>
	list_role_permissions(db, admin_membership()),
);

/** Switches one permission of one role in this tenant. */
export const set_role_permission = command(
	v.object({
		role: v.string(),
		permission: v.string(),
		allowed: v.boolean(),
	}),
	async (change) => {
		const membership = admin_membership();
		await checked(() =>
			core_set_role_permission(db, membership, change),
		);
		void get_permission_matrix().refresh();
	},
);

/** Puts back a role's built-in permissions, or every role's. */
export const reset_role_permissions = command(
	v.optional(v.string()),
	async (role) => {
		const membership = admin_membership();
		await core_reset_role_permissions(db, membership, role);
		void get_permission_matrix().refresh();
	},
);

/**
 * Members of the active tenant, oldest first, with what the viewer may
 * do to them.
 */
export const get_members = query(async () => {
	const membership = admin_membership();

	return {
		members: await list_members(auth(), membership.tenant_id),
		/** Roles the viewer may give, and whose holders they may change. */
		grantable: grantable_roles(membership),
		can_add: has_permission(membership, 'create:member'),
		can_change_role: has_permission(membership, 'update:member'),
		can_remove: has_permission(membership, 'delete:member'),
	};
});

/** The signed-in admin's membership and user ID. */
function acting_admin() {
	const membership = admin_membership();
	// admin_membership refuses a request with no user.
	const user_id = getRequestEvent().locals.user?.id ?? '';

	return { membership, user_id };
}

/**
 * Adds a person to this tenant. Someone without a Werker user gets one
 * with this password. Says whether a user was created.
 */
export const add_member = command(
	v.object({
		email: v.pipe(v.string(), v.maxLength(320)),
		password: v.pipe(v.string(), v.maxLength(128)),
		role: v.string(),
	}),
	async (input) => {
		const { membership } = acting_admin();

		const added = await checked(() =>
			core_add_member(auth(), membership, input),
		);

		void get_members().refresh();

		return { user_created: added.user_created };
	},
);

/** Changes a member's role in this tenant. */
export const set_member_role = command(
	v.object({ user_id: v.string(), role: v.string() }),
	async (input) => {
		const { membership, user_id } = acting_admin();
		await checked(() =>
			change_member_role(auth(), membership, user_id, input),
		);
		void get_members().refresh();
	},
);

/** Removes a member from this tenant. */
export const remove_member = command(v.string(), async (target) => {
	const { membership, user_id } = acting_admin();
	await checked(() =>
		core_remove_member(auth(), membership, user_id, target),
	);
	void get_members().refresh();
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
		sandbox_adapter: v.picklist(sandbox_adapter_names),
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

/**
 * Stores the sandbox provider's API key (Daytona), or removes it with
 * null. It is sealed here and only a worker can open it.
 */
export const save_sandbox_key = command(
	v.nullable(v.pipe(v.string(), v.maxLength(512))),
	async (key) => {
		instance_admin();
		await set_sandbox_key(
			db,
			key,
			// Seals only: the web app cannot open a stored credential.
			read_seal_key(WERKER_SEAL_PUBLIC_KEY, WERKER_SECRET_KEY),
		);
		void get_instance().refresh();
	},
);
