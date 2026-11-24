import { audit, short } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { permitted_feed } from '#lib/server/live.js';
import { command, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	archive_factory_thread as core_archive_factory_thread,
	create_factory as core_create_factory,
	create_factory_thread as core_create_factory_thread,
	get_factory as core_get_factory,
	get_factory_presets as core_get_factory_presets,
	get_factory_thread as core_get_factory_thread,
	reset_factory_preset as core_reset_factory_preset,
	save_factory_preset as core_save_factory_preset,
	send_factory_message as core_send_factory_message,
	set_factory_settings as core_set_factory_settings,
	update_factory_member as core_update_factory_member,
	factory_conversation_prompt,
	factory_default_turn_limit,
	follow_factories,
	follow_factory_thread,
	follow_factory_threads,
	has_permission,
} from '@werkerai/core';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));
const thread_key = v.object({ factory_id: id, thread_id: id });
const tools = v.array(v.picklist(['shell', 'classify']));
const role = v.picklist(['lead', 'member']);

/** The tenant's factories, live: the list and the sidebar follow it. */
export const watch_factories = query.live(async function* () {
	const { membership, values } = permitted_feed(
		'view:agent',
		(tenant_id, options) => follow_factories(db, tenant_id, options),
	);

	for await (const factories of values)
		yield {
			factories,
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

export const watch_factory_thread = query.live(
	thread_key,
	async function* ({ factory_id, thread_id }) {
		const { values } = permitted_feed(
			'view:agent',
			(tenant_id, options) =>
				follow_factory_thread(
					db,
					tenant_id,
					factory_id,
					thread_id,
					options,
				),
		);

		for await (const detail of values) yield found(detail);
	},
);

export const create_factory = command(
	v.object({
		name: id,
		description: v.string(),
		members: v.array(
			v.object({
				agent_id: id,
				model_id: id,
				responsibilities: id,
				role,
				allowed_tools: tools,
			}),
		),
		// Start from a saved team; `members` is then not used.
		starter_id: v.optional(id),
		// With a starter: one model for the whole team.
		model_id: v.optional(id),
	}),
	async (input) => {
		const membership = membership_for('create:agent');

		const factory_id = await checked(() =>
			core_create_factory(
				db,
				membership.tenant_id,
				// The default team is written from the brief afterwards.
				{ ...input, specialise: true },
				author(),
			),
		);

		await audit(membership.tenant_id, {
			action: 'factory.saved',
			message: `Created factory ${input.name.trim()}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: input.name.trim(),
					role: 'primary',
				},
			],
			data: input.starter_id
				? { created: true, starter_id: input.starter_id }
				: { created: true, members: input.members.length },
		});

		return factory_id;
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

/** A factory's rooms, live: rooms its members open appear as they do. */
export const watch_factory_threads = query.live(
	id,
	async function* (factory_id) {
		const { values } = permitted_feed(
			'view:agent',
			(tenant_id, options) =>
				follow_factory_threads(db, tenant_id, factory_id, options),
		);

		for await (const threads of values) yield threads;
	},
);

export const create_factory_thread = command(
	v.object({ factory_id: id, subject: id }),
	async ({ factory_id, subject }) => {
		const membership = membership_for('run:agent');

		return found(
			await checked(() =>
				core_create_factory_thread(
					db,
					membership.tenant_id,
					factory_id,
					{ subject },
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
