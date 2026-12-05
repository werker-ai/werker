import { run } from '#lib/server/api/operations.js';
import { audit } from '#lib/server/audit.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import { command, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	archive_factory_thread as core_archive_factory_thread,
	attach_factory_workflow as core_attach_factory_workflow,
	delete_factory as core_delete_factory,
	detach_factory_workflow as core_detach_factory_workflow,
	rename_factory as core_rename_factory,
	set_factory_settings as core_set_factory_settings,
	update_factory_member as core_update_factory_member,
	factory_workflow_attach_input,
	has_permission,
	list_query_schema,
	operate,
	short,
} from '@werkerai/core';
import {
	factory_conversation_prompt,
	factory_default_turn_limit,
} from '@werkerai/domain';
import { member_tool_names } from '@werkerai/rules';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));
const thread_key = v.object({ factory_id: id, thread_id: id });
const tools = v.array(v.picklist(member_tool_names));

/**
 * The workspace's factories as the index first shows them. It follows
 * changes on `/factories/activity`.
 */
export const get_factories = query(async () => {
	const membership = membership_for('view:agent');

	return {
		factories: await run(operate.factories_list, {}),
		can_create: has_permission(membership, 'create:agent'),
	};
});

export const get_factory = query(id, (factory_id) =>
	run(operate.factories_get, { factory_id }),
);

export const get_factory_thread = query(thread_key, (key) =>
	run(operate.factories_thread, key),
);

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
					membership.workspace_id,
					factory_id,
					member_id,
					input,
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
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
					membership.workspace_id,
					factory_id,
					input,
					author(),
				),
			),
		);

		const name = input.name.trim();

		await audit(membership.workspace_id, {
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
					membership.workspace_id,
					factory_id,
					settings,
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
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
	(input) => run(operate.factories_open_thread, input),
);

export const archive_factory_thread = command(
	thread_key,
	async ({ factory_id, thread_id }) => {
		const membership = membership_for('run:agent');

		const archived = await core_archive_factory_thread(
			db,
			membership.workspace_id,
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
	async (input) => {
		const { factory_id, thread_id } = input;

		await run(operate.factories_send, input);
		await get_factory_thread({ factory_id, thread_id }).refresh();
	},
);

/**
 * `/stop` in a room: stops every turn of it that is queued, running
 * or waiting, and what those set off in rooms they opened, with no
 * follow-up turn. Returns how many turns it stopped here and in those
 * other rooms.
 */
export const stop_factory_room = command(thread_key, async (key) => {
	const stopped = await run(operate.factories_stop, key);

	await get_factory_thread(key).refresh();

	return stopped;
});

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
			core_delete_factory(db, membership.workspace_id, factory_id),
		),
	);

	await audit(membership.workspace_id, {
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

/** A factory's attached workflows and the terms each is attached on. */
export const get_factory_workflows = query(id, (factory_id) =>
	run(operate.factories_workflows, { factory_id }),
);

/**
 * The workspace's saved workflows, to choose from when attaching,
 * searched and paged where they are stored. A search finds a
 * workflow on any page, not only the first.
 */
export const get_attachable_workflows = query(
	list_query_schema,
	(list) => run(operate.workflows_list, list),
);

/**
 * Attaches a saved workflow to a factory as available, or required for
 * a named kind of work. Attaching a workflow the factory already has
 * changes the terms it is attached on.
 */
export const attach_factory_workflow = command(
	factory_workflow_attach_input,
	async ({ factory_id, ...input }) => {
		const membership = membership_for('update:agent');

		found(
			await checked(() =>
				core_attach_factory_workflow(
					db,
					membership.workspace_id,
					factory_id,
					input,
				),
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.saved',
			message: `Changed the workflows of factory ${short(factory_id)}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: short(factory_id),
					role: 'primary',
				},
			],
			data: {
				workflow_id: input.workflow_id,
				requirement: input.requirement,
				kind_of_work: input.kind_of_work ?? '',
				applies_when: input.applies_when ?? '',
			},
		});
		await get_factory_workflows(factory_id).refresh();
	},
);

/** Removes a factory's attachment of a workflow. */
export const detach_factory_workflow = command(
	v.object({ factory_id: id, attachment_id: id }),
	async ({ factory_id, attachment_id }) => {
		const membership = membership_for('update:agent');

		await checked(() =>
			core_detach_factory_workflow(
				db,
				membership.workspace_id,
				factory_id,
				attachment_id,
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.saved',
			message: `Removed a workflow from factory ${short(factory_id)}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: short(factory_id),
					role: 'primary',
				},
			],
			data: { attachment_id },
		});
		await get_factory_workflows(factory_id).refresh();
	},
);
