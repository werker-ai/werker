import { get_run_models } from '#lib/remote/runs.remote.js';
import { audit, instance_entity } from '#lib/server/audit.js';
import {
	checked,
	instance_admin,
	membership_for,
} from '#lib/server/auth/guards.js';
import { auth, db } from '#lib/server/db.js';
import {
	WERKER_SEAL_PUBLIC_KEY,
	WERKER_SECRET_KEY,
} from '$app/env/private';
import { command, getRequestEvent, query } from '$app/server';
import {
	change_member_role,
	add_member as core_add_member,
	allow_all_models as core_allow_all_models,
	check_models as core_check_models,
	get_classifier_choice as core_get_classifier_choice,
	get_planning_model as core_get_planning_model,
	remove_member as core_remove_member,
	reset_role_permissions as core_reset_role_permissions,
	set_allowed_models as core_set_allowed_models,
	set_classifier as core_set_classifier,
	set_planning_model as core_set_planning_model,
	set_role_permission as core_set_role_permission,
	get_instance_settings,
	get_usage_overview,
	get_visitor_analytics,
	grantable_roles,
	has_permission,
	list_audit_page,
	list_instance_audit,
	list_members,
	list_query_schema,
	list_role_permissions,
	list_workspace_connections,
	list_workspace_models,
	read_seal_key,
	set_sandbox_key,
	short,
	time_zone_schema,
	update_instance_settings,
} from '@werkerai/core';
import {
	sandbox_adapter_names,
	sandbox_networks,
} from '@werkerai/domain';
import { email_address_length } from '@werkerai/rules';
import * as v from 'valibot';

const admin_membership = () => membership_for('configure:settings');

/**
 * What the workspace's runs spent over the last 30 days: per day in the
 * viewer's `time_zone`, per model, and the runs that spent most.
 */
export const get_usage = query(time_zone_schema, (time_zone) => {
	const membership = admin_membership();

	return get_usage_overview(db, membership.workspace_id, time_zone);
});

/**
 * What each role may do with each resource in this workspace, and which
 * of those the viewer may change.
 */
export const get_permission_matrix = query(() =>
	list_role_permissions(db, admin_membership()),
);

/** Switches one permission of one role in this workspace. */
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
		await audit(membership.workspace_id, {
			action: 'role.permission_changed',
			message: `${change.allowed ? 'Allowed' : 'Stopped'} ${change.role} to ${change.permission}.`,
			entities: [
				{
					type: 'role',
					id: change.role,
					label: change.role,
					role: 'primary',
				},
			],
			data: {
				permission: change.permission,
				allowed: change.allowed,
			},
		});
		void get_permission_matrix().refresh();
	},
);

/** Puts back a role's built-in permissions, or every role's. */
export const reset_role_permissions = command(
	v.optional(v.string()),
	async (role) => {
		const membership = admin_membership();
		await core_reset_role_permissions(db, membership, role);
		await audit(membership.workspace_id, {
			action: 'role.permissions_reset',
			message: role
				? `Put back the built-in permissions of ${role}.`
				: 'Put back the built-in permissions of every role.',
			entities: role
				? [{ type: 'role', id: role, label: role, role: 'primary' }]
				: [],
		});
		void get_permission_matrix().refresh();
	},
);

/**
 * Members of the active workspace, oldest first, with what the viewer may
 * do to them.
 */
export const get_members = query(async () => {
	const membership = admin_membership();

	return {
		members: await list_members(auth(), membership.workspace_id),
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
 * Adds a person to this workspace. Someone without a Werker user gets one
 * with this password. Says whether a user was created.
 */
export const add_member = command(
	v.object({
		email: v.pipe(v.string(), v.maxLength(email_address_length)),
		password: v.pipe(v.string(), v.maxLength(128)),
		role: v.string(),
	}),
	async (input) => {
		const { membership } = acting_admin();

		const added = await checked(() =>
			core_add_member(auth(), membership, input),
		);

		await audit(membership.workspace_id, {
			action: 'member.added',
			message: `Added ${input.email} as ${input.role}.`,
			entities: [
				{
					type: 'member',
					id: input.email,
					label: input.email,
					role: 'primary',
				},
			],
			data: { role: input.role, user_created: added.user_created },
		});

		void get_members().refresh();

		return { user_created: added.user_created };
	},
);

/** Changes a member's role in this workspace. */
export const set_member_role = command(
	v.object({ user_id: v.string(), role: v.string() }),
	async (input) => {
		const { membership, user_id } = acting_admin();
		await checked(() =>
			change_member_role(auth(), membership, user_id, input),
		);
		await audit(membership.workspace_id, {
			action: 'member.role_changed',
			message: `Changed member ${short(input.user_id)} to ${input.role}.`,
			entities: [
				{
					type: 'member',
					id: input.user_id,
					label: short(input.user_id),
					role: 'primary',
				},
			],
			data: { role: input.role },
		});
		void get_members().refresh();
	},
);

/** Removes a member from this workspace. */
export const remove_member = command(v.string(), async (target) => {
	const { membership, user_id } = acting_admin();
	await checked(() =>
		core_remove_member(auth(), membership, user_id, target),
	);
	await audit(membership.workspace_id, {
		action: 'member.removed',
		message: `Removed member ${short(target)}.`,
		entities: [
			{
				type: 'member',
				id: target,
				label: short(target),
				role: 'primary',
			},
		],
	});
	void get_members().refresh();
});

/** Model provider connections of the active workspace (no secrets). */
export const get_connections = query(() => {
	const membership = membership_for('view:connection');

	return list_workspace_connections(db, membership.workspace_id);
});

const model_admin = () => membership_for('update:connection');

/**
 * Every chat model the workspace's connections offer, whether its key can
 * use it, and whether the workspace allows it; with each connection's
 * last check.
 */
export const get_models = query(() => {
	const membership = membership_for('view:connection');

	return list_workspace_models(db, membership.workspace_id);
});

/**
 * The model that plans described work for this workspace; null while the
 * model picked for the work plans it too.
 */
export const get_planning_model = query(() => {
	const membership = membership_for('view:connection');

	return core_get_planning_model(db, membership.workspace_id);
});

/** Sets the planning model; null goes back to the picked model. */
export const set_planning_model = command(
	v.nullable(v.string()),
	async (model_id) => {
		const membership = model_admin();

		const chosen = await checked(() =>
			core_set_planning_model(db, membership.workspace_id, model_id),
		);

		await audit(membership.workspace_id, {
			action: 'models.planning_changed',
			message: chosen
				? `Set the planning model to ${chosen}.`
				: 'Planning uses the model picked for the work again.',
			entities: [],
			data: { model: chosen },
		});
		void get_planning_model().refresh();
	},
);

/**
 * The workspace's decision model (classify@1): which connection and
 * model serve it, and every classifier its connections offer.
 */
export const get_classifier_choice = query(() => {
	const membership = membership_for('view:connection');

	return core_get_classifier_choice(db, membership.workspace_id);
});

/** Serves classify@1 with this connection's classifier model. */
export const set_classifier = command(
	v.object({
		connection_id: v.pipe(v.string(), v.minLength(1)),
		model_id: v.pipe(v.string(), v.minLength(1)),
	}),
	async (choice) => {
		const membership = model_admin();

		await checked(() =>
			core_set_classifier(db, membership.workspace_id, choice),
		);
		await audit(membership.workspace_id, {
			action: 'models.classifier_changed',
			message: `Set the decision model to ${choice.model_id}.`,
			entities: [],
			data: { model: choice.model_id },
		});
		void get_classifier_choice().refresh();
	},
);

/** Allows only these models in the workspace. */
export const set_allowed_models = command(
	v.array(v.string()),
	async (model_ids) => {
		const membership = model_admin();
		await checked(() =>
			core_set_allowed_models(db, membership.workspace_id, model_ids),
		);
		await audit(membership.workspace_id, {
			action: 'models.allowed_changed',
			message: `Allowed only ${model_ids.length} ${model_ids.length === 1 ? 'model' : 'models'}.`,
			entities: [],
			// Model names only, cut short: a list, not a request body.
			data: {
				count: model_ids.length,
				models: model_ids.join(', ').slice(0, 500),
			},
		});
		void get_models().refresh();
		void get_run_models().refresh();
	},
);

/** Allows every available model again. */
export const allow_all_models = command(async () => {
	const membership = model_admin();
	await core_allow_all_models(db, membership.workspace_id);
	await audit(membership.workspace_id, {
		action: 'models.allowed_changed',
		message: 'Allowed every available model.',
		entities: [],
		data: { count: null, models: 'all' },
	});
	void get_models().refresh();
	void get_run_models().refresh();
});

/**
 * Asks workers to check the workspace's models with each provider. The
 * check runs in a worker (it holds the keys); the page re-reads the
 * results when the admin refreshes them.
 */
export const check_models = command(async () => {
	const membership = model_admin();
	await core_check_models(db, membership.workspace_id);
});

/** The instance's settings and its sandbox host's last check. */
export const get_instance = query(() => {
	instance_admin();

	return get_instance_settings(db);
});

const count = v.nullable(
	v.pipe(v.number(), v.integer(), v.minValue(1)),
);

/**
 * Visitor analytics for the whole site over the last 30 days, with
 * days in the viewer's `time_zone`. Instance admins only.
 */
export const get_analytics = query(time_zone_schema, (time_zone) => {
	instance_admin();

	return get_visitor_analytics(db, time_zone);
});

/** Saves the instance's run and sandbox settings. */
export const save_instance = command(
	v.object({
		worker_concurrency: v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
		),
		default_workspace_run_limit: count,
		sandbox_adapter: v.picklist(sandbox_adapter_names),
		sandbox_host: v.nullable(v.string()),
		sandbox_memory_mb: count,
		sandbox_cpus: v.nullable(v.pipe(v.number(), v.minValue(0.1))),
		sandbox_pids_limit: count,
		sandbox_max_running: count,
		sandbox_stop_waiting: v.boolean(),
		sandbox_network: v.picklist(sandbox_networks),
		sandbox_allowed_hosts: v.array(v.string()),
		attachment_count: v.pipe(v.number(), v.integer()),
		attachment_file_mb: v.pipe(v.number(), v.integer()),
	}),
	async (change) => {
		instance_admin();
		await checked(() => update_instance_settings(db, change));
		await audit(null, {
			action: 'instance.settings_changed',
			message: 'Changed the instance settings.',
			entities: [instance_entity],
			data: {
				sandbox_adapter: change.sandbox_adapter,
				sandbox_host: change.sandbox_host,
				sandbox_network: change.sandbox_network,
				sandbox_cpus: change.sandbox_cpus,
				sandbox_memory_mb: change.sandbox_memory_mb,
				sandbox_max_running: change.sandbox_max_running,
				worker_concurrency: change.worker_concurrency,
			},
		});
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
		// Only that a key was saved or removed: never the key.
		await audit(null, {
			action: key?.trim()
				? 'instance.sandbox_key_saved'
				: 'instance.sandbox_key_removed',
			message: key?.trim()
				? 'Saved a sandbox provider key.'
				: 'Removed the sandbox provider key.',
			entities: [instance_entity],
		});
		void get_instance().refresh();
	},
);

/**
 * One page of the workspace's audit events, searched, filtered and sorted
 * in the database; with a thing's type and ID, only the events
 * touching it.
 */
export const get_audit_page = query(
	v.object({
		entity_type: v.optional(v.pipe(v.string(), v.maxLength(32))),
		entity_id: v.optional(v.pipe(v.string(), v.maxLength(128))),
		list: list_query_schema,
	}),
	({ list, ...about }) => {
		const membership = membership_for('view:audit');

		return list_audit_page(db, membership.workspace_id, about, list);
	},
);

/** The instance's own latest events, for an instance admin; none for anyone else. */
export const get_instance_audit = query(async () => {
	membership_for('view:audit');

	return getRequestEvent().locals.user?.instance_admin
		? list_instance_audit(db, 20)
		: [];
});
