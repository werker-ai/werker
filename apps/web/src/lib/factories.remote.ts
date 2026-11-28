import { audit, audit_run, short } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { command, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	archive_factory_thread as core_archive_factory_thread,
	create_factory_thread as core_create_factory_thread,
	delete_factory as core_delete_factory,
	get_factory as core_get_factory,
	get_factory_presets as core_get_factory_presets,
	get_factory_thread as core_get_factory_thread,
	list_factories as core_list_factories,
	rename_factory as core_rename_factory,
	reset_factory_preset as core_reset_factory_preset,
	save_factory_preset as core_save_factory_preset,
	send_factory_message as core_send_factory_message,
	set_factory_settings as core_set_factory_settings,
	stop_factory_room as core_stop_factory_room,
	update_factory_member as core_update_factory_member,
	has_permission,
} from '@werkerai/core';
import {
	factory_conversation_prompt,
	factory_default_turn_limit,
} from '@werkerai/domain';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));
const thread_key = v.object({ factory_id: id, thread_id: id });
const tools = v.array(v.picklist(['shell', 'classify']));
const role = v.picklist(['lead', 'member']);

/**
 * The tenant's factories as the index first shows them. It follows
 * changes on `/factories/activity`.
 */
export const get_factories = query(async () => {
	const membership = membership_for('view:agent');

	return {
		factories: await core_list_factories(db, membership.tenant_id),
		can_create: has_permission(membership, 'create:agent'),
	};
});

export const get_factory = query(id, async (factory_id) => {
	const membership = membership_for('view:agent');

	return found(
		await core_get_factory(db, membership.tenant_id, factory_id),
	);
});

export const get_factory_thread = query(
	thread_key,
	async ({ factory_id, thread_id }) => {
		const membership = membership_for('view:agent');

		return found(
			await core_get_factory_thread(
				db,
				membership.tenant_id,
				factory_id,
				thread_id,
			),
		);
	},
);

/** The role presets new factory members start from. */
export const get_factory_presets = query(() => {
	const membership = membership_for('view:agent');

	return core_get_factory_presets(db, membership.tenant_id);
});

export const save_factory_preset = command(
	v.object({
		role,
		name: id,
		instructions: id,
		responsibilities: id,
		model_id: id,
		allowed_tools: tools,
	}),
	async ({ role, ...input }) => {
		const membership = membership_for('update:agent');
		await checked(() =>
			core_save_factory_preset(
				db,
				membership.tenant_id,
				role,
				input,
				author(),
			),
		);
		await audit(membership.tenant_id, {
			action: 'factory.preset_saved',
			message: `Changed the ${role} preset for new factory members.`,
			entities: [],
			data: {
				role,
				name: input.name,
				model_id: input.model_id,
				allowed_tools: input.allowed_tools.join(', '),
			},
		});
		await get_factory_presets().refresh();
	},
);

export const reset_factory_preset = command(role, async (role) => {
	const membership = membership_for('update:agent');
	await core_reset_factory_preset(
		db,
		membership.tenant_id,
		role,
		author(),
	);
	await audit(membership.tenant_id, {
		action: 'factory.preset_reset',
		message: `Put back the built-in ${role} preset for new factory members.`,
		entities: [],
		data: { role },
	});
	await get_factory_presets().refresh();
});

export const update_factory_member = command(
	v.object({
		factory_id: id,
		member_id: id,
		agent: v.object({ name: id, instructions: id }),
		model_id: id,
		responsibilities: id,
		allowed_tools: tools,
	}),
	async ({ factory_id, member_id, ...input }) => {
		const membership = membership_for('update:agent');

		found(
			await checked(() =>
				core_update_factory_member(
					db,
					membership.tenant_id,
					factory_id,
					member_id,
					input,
					author(),
				),
			),
		);
		await audit(membership.tenant_id, {
			action: 'factory.member_changed',
			message: `Changed factory member ${input.agent.name}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: short(factory_id),
					role: 'primary',
				},
			],
			data: {
				member_id,
				model_id: input.model_id,
				allowed_tools: input.allowed_tools.join(', '),
			},
		});
	},
);

/** The built-in room settings, shown until a factory sets its own. */
export const get_builtin_room_settings = query(() => {
	membership_for('view:agent');

	return {
		conversation_prompt: factory_conversation_prompt,
		turn_limit: factory_default_turn_limit,
	};
});

/** Changes a factory's name and description; it records a version. */
export const rename_factory = command(
	v.object({ factory_id: id, name: id, description: v.string() }),
	async ({ factory_id, ...input }) => {
		const membership = membership_for('update:agent');

		found(
			await checked(() =>
				core_rename_factory(
					db,
					membership.tenant_id,
					factory_id,
					input,
					author(),
				),
			),
		);

		const name = input.name.trim();

		await audit(membership.tenant_id, {
			action: 'factory.saved',
			message: `Renamed factory ${short(factory_id)} to ${name}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: name,
					role: 'primary',
				},
			],
			data: { created: false, name },
		});
		await Promise.all([
			get_factory(factory_id).refresh(),
			get_factories().refresh(),
		]);
	},
);

/** Sets how a factory's rooms run; blank or null restores a built-in. */
export const set_factory_settings = command(
	v.object({
		factory_id: id,
		conversation_prompt: v.string(),
		turn_limit: v.nullable(
			v.pipe(v.number(), v.integer(), v.minValue(1)),
		),
		listen: v.boolean(),
	}),
	async ({ factory_id, ...settings }) => {
		const membership = membership_for('update:agent');

		found(
			await checked(() =>
				core_set_factory_settings(
					db,
					membership.tenant_id,
					factory_id,
					settings,
					author(),
				),
			),
		);
		await audit(membership.tenant_id, {
			action: 'factory.saved',
			message: `Changed how the rooms of factory ${short(factory_id)} run.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: short(factory_id),
					role: 'primary',
				},
			],
			data: {
				created: false,
				custom_prompt: settings.conversation_prompt.trim() !== '',
				turn_limit: settings.turn_limit,
				listen: settings.listen,
			},
		});
		await get_factory(factory_id).refresh();
	},
);

/**
 * Opens a room. `team_id`: absent for the factory's first team, null
 * for the leads' room ("Whole factory (leads)"), else one of its teams.
 */
export const create_factory_thread = command(
	v.object({
		factory_id: id,
		subject: id,
		team_id: v.optional(v.nullable(id)),
	}),
	async ({ factory_id, subject, team_id }) => {
		const membership = membership_for('run:agent');

		return found(
			await checked(() =>
				core_create_factory_thread(
					db,
					membership.tenant_id,
					factory_id,
					{ subject, team_id },
				),
			),
		);
	},
);

export const archive_factory_thread = command(
	thread_key,
	async ({ factory_id, thread_id }) => {
		const membership = membership_for('run:agent');

		const archived = await core_archive_factory_thread(
			db,
			membership.tenant_id,
			factory_id,
			thread_id,
		);

		if (!archived) error(404, 'Open thread not found');
		await get_factory_thread({ factory_id, thread_id }).refresh();
	},
);

export const send_factory_message = command(
	v.object({
		factory_id: id,
		thread_id: id,
		recipient_agent_ids: v.pipe(v.array(id), v.minLength(1)),
		content: id,
		idempotency_key: id,
	}),
	async ({ factory_id, thread_id, ...input }) => {
		const membership = membership_for('run:agent');
		await checked(() =>
			core_send_factory_message(
				db,
				membership.tenant_id,
				factory_id,
				thread_id,
				input,
			),
		);
		await get_factory_thread({ factory_id, thread_id }).refresh();
	},
);

/**
 * `/stop` in a room: stops every turn of it that is queued, running
 * or waiting, and what those set off in rooms they opened, with no
 * follow-up turn. Returns how many turns it stopped here and in those
 * other rooms.
 */
export const stop_factory_room = command(
	thread_key,
	async ({ factory_id, thread_id }) => {
		const membership = membership_for('update:run');

		const stopped = found(
			await core_stop_factory_room(
				db,
				membership.tenant_id,
				factory_id,
				thread_id,
			),
		);

		for (const turn of stopped)
			await audit_run(
				membership.tenant_id,
				turn.run_id,
				'run.cancelled',
				{
					from: 'room',
					thread_id,
				},
			);
		await get_factory_thread({ factory_id, thread_id }).refresh();

		const here = stopped.filter(
			(turn) => turn.thread_id === thread_id,
		).length;

		return { here, elsewhere: stopped.length - here };
	},
);

/**
 * Deletes a factory for good, once the page has had the person
 * confirm it. Its runs, costs, versions and audit events stay, and its
 * project stays with no factory. Refused while it has work in
 * progress.
 */
export const delete_factory = command(id, async (factory_id) => {
	const membership = membership_for('delete:agent');

	const deleted = found(
		await checked(() =>
			core_delete_factory(db, membership.tenant_id, factory_id),
		),
	);

	await audit(membership.tenant_id, {
		action: 'factory.deleted',
		message: `Deleted factory ${deleted.name}.`,
		entities: [
			{
				type: 'factory',
				id: factory_id,
				label: deleted.name,
				role: 'primary',
			},
		],
		data: {
			factory_id,
			name: deleted.name,
			agents_deleted: deleted.agents_deleted,
		},
	});
	await get_factories().refresh();

	return deleted;
});
