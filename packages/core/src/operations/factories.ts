import * as v from 'valibot';
import { run_action, short } from '../audit.ts';
import {
	get_factory,
	list_factories,
} from '../factories/factories.ts';
import {
	create_factory_thread,
	get_factory_thread,
	list_factory_threads,
	send_factory_message,
	stop_factory_room,
} from '../factories/threads.ts';
import {
	attach_factory_workflow,
	detach_factory_workflow,
	factory_workflow_requirement,
	list_factory_workflows,
} from '../factories/workflows.ts';
import { define_operation, found } from './define.ts';
import { text_schema } from './schemas.ts';

const thread_key = v.object({
	factory_id: text_schema,
	thread_id: text_schema,
});

export const factories_list = define_operation({
	name: 'factories.list',
	kind: 'read',
	summary: 'The factories in the workspace.',
	permission: 'view:agent',
	input: v.object({}),
	run: ({ db, workspace_id }) => list_factories(db, workspace_id),
});

export const factories_get = define_operation({
	name: 'factories.get',
	kind: 'read',
	summary: 'One factory with its teams and members.',
	permission: 'view:agent',
	input: v.object({ factory_id: text_schema }),
	run: async ({ db, workspace_id }, { factory_id }) =>
		found(await get_factory(db, workspace_id, factory_id)),
});

export const factories_threads = define_operation({
	name: 'factories.threads',
	kind: 'read',
	summary: 'A factory’s rooms.',
	permission: 'view:agent',
	input: v.object({ factory_id: text_schema }),
	run: ({ db, workspace_id }, { factory_id }) =>
		list_factory_threads(db, workspace_id, factory_id),
});

export const factories_thread = define_operation({
	name: 'factories.thread',
	kind: 'read',
	summary:
		'One room: who is in it, its messages and the turns taken. Read it again to follow it.',
	permission: 'view:agent',
	input: thread_key,
	run: async ({ db, workspace_id }, { factory_id, thread_id }) =>
		found(
			await get_factory_thread(
				db,
				workspace_id,
				factory_id,
				thread_id,
			),
		),
});

export const factories_open_thread = define_operation({
	name: 'factories.open_thread',
	kind: 'write',
	summary:
		'Opens a room in a factory. Leave out `team_id` for its first team; null is the leads’ room.',
	permission: 'run:agent',
	input: v.object({
		factory_id: text_schema,
		subject: text_schema,
		team_id: v.optional(v.nullable(text_schema)),
	}),
	run: async (
		{ db, workspace_id },
		{ factory_id, subject, team_id },
	) =>
		found(
			await create_factory_thread(db, workspace_id, factory_id, {
				subject,
				team_id,
			}),
		),
});

export const factories_send = define_operation({
	name: 'factories.send',
	kind: 'write',
	summary:
		'Sends a message to a room; each member it addresses takes a turn. A retry with the same `idempotency_key` sends nothing more.',
	permission: 'run:agent',
	input: v.object({
		factory_id: text_schema,
		thread_id: text_schema,
		recipient_agent_ids: v.pipe(v.array(text_schema), v.minLength(1)),
		content: text_schema,
		idempotency_key: text_schema,
	}),
	run: async (context, { factory_id, thread_id, ...input }) => {
		const sent = await send_factory_message(
			context.db,
			context.workspace_id,
			factory_id,
			thread_id,
			input,
		);

		// A retry sends nothing, so it is not counted again. Never the
		// message itself.
		if (sent.created)
			await context.audit({
				action: 'factory.message_sent',
				message: `Sent a message in room ${short(thread_id)}.`,
				entities: [
					{
						type: 'thread',
						id: thread_id,
						label: short(thread_id),
						role: 'primary',
					},
					{
						type: 'factory',
						id: factory_id,
						label: short(factory_id),
						role: 'related',
					},
					...sent.run_ids.map(
						(id) =>
							({
								type: 'run',
								id,
								label: short(id),
								role: 'related',
							}) as const,
					),
				],
				data: { turns: sent.run_ids.length },
			});

		return sent;
	},
});

export const factories_stop = define_operation({
	name: 'factories.stop',
	kind: 'write',
	summary:
		'Stops every turn of a room that is queued, running or waiting, and what those set off in rooms they opened.',
	permission: 'update:run',
	input: thread_key,
	run: async (context, { factory_id, thread_id }) => {
		const stopped = found(
			await stop_factory_room(
				context.db,
				context.workspace_id,
				factory_id,
				thread_id,
			),
		);

		for (const turn of stopped)
			await context.audit(
				run_action('run.cancelled', turn.run_id, {
					from: 'room',
					thread_id,
				}),
			);

		const here = stopped.filter(
			(turn) => turn.thread_id === thread_id,
		).length;

		return { here, elsewhere: stopped.length - here };
	},
});

export const factories_workflows = define_operation({
	name: 'factories.workflows',
	kind: 'read',
	summary:
		'A factory\u2019s attached workflows and the terms each is attached on.',
	permission: 'view:agent',
	input: v.object({ factory_id: text_schema }),
	run: ({ db, workspace_id }, { factory_id }) =>
		list_factory_workflows(db, workspace_id, factory_id),
});

export const factories_attach_workflow = define_operation({
	name: 'factories.attach_workflow',
	kind: 'write',
	summary:
		'Attaches a saved workflow to a factory as available, or required for a named kind of work.',
	permission: 'update:agent',
	input: v.object({
		factory_id: text_schema,
		workflow_id: text_schema,
		requirement: factory_workflow_requirement,
		kind_of_work: v.optional(v.string()),
		applies_when: v.optional(v.string()),
	}),
	run: async (
		context,
		{
			factory_id,
			workflow_id,
			requirement,
			kind_of_work,
			applies_when,
		},
	) =>
		found(
			await attach_factory_workflow(
				context.db,
				context.workspace_id,
				factory_id,
				{
					workflow_id,
					requirement,
					kind_of_work,
					applies_when,
				},
			),
		),
});

export const factories_detach_workflow = define_operation({
	name: 'factories.detach_workflow',
	kind: 'write',
	summary: 'Removes a factory\u2019s attachment of a workflow.',
	permission: 'update:agent',
	input: v.object({
		factory_id: text_schema,
		attachment_id: text_schema,
	}),
	run: async (context, { factory_id, attachment_id }) => {
		await detach_factory_workflow(
			context.db,
			context.workspace_id,
			factory_id,
			attachment_id,
		);

		return { removed: true };
	},
});
