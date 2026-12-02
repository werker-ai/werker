import * as v from 'valibot';
import { run_action } from '../audit.ts';
import { queue_run } from '../runs/runs.ts';
import {
	create_agent,
	get_agent,
	list_agents_page,
	update_agent,
} from '../workflows.ts';
import { define_operation, found } from './define.ts';
import {
	id_schema,
	list_query_schema,
	name_schema,
	text_schema,
} from './schemas.ts';

export const agents_list = define_operation({
	name: 'agents.list',
	kind: 'read',
	summary: 'One page of the saved agents, searched and sorted.',
	permission: 'view:agent',
	input: list_query_schema,
	run: ({ db, workspace_id }, query) =>
		list_agents_page(db, workspace_id, query),
});

export const agents_get = define_operation({
	name: 'agents.get',
	kind: 'read',
	summary: 'One saved agent and the workflows using it.',
	permission: 'view:agent',
	input: v.object({ agent_id: text_schema }),
	run: async ({ db, workspace_id }, { agent_id }) =>
		found(await get_agent(db, workspace_id, agent_id)),
});

export const agents_create = define_operation({
	name: 'agents.create',
	kind: 'write',
	summary:
		'Saves a new agent with a name and standing instructions. Give it a task for it to run by itself.',
	permission: 'create:agent',
	input: v.object({
		name: v.string(),
		instructions: v.string(),
		task: v.optional(v.string()),
	}),
	run: async (context, { task, ...agent }) => {
		const created = await create_agent(
			context.db,
			context.workspace_id,
			task === undefined ? agent : { ...agent, task },
			context.author,
		);

		await context.audit({
			action: 'agent.saved',
			message: `Created agent ${created.name}.`,
			entities: [
				{
					type: 'agent',
					id: created.id,
					label: created.name,
					role: 'primary',
				},
			],
			data: { created: true },
		});

		return created;
	},
});

export const agents_update = define_operation({
	name: 'agents.update',
	kind: 'write',
	summary:
		'Changes a saved agent’s name, instructions and task. Runs already queued keep it as it was.',
	permission: 'update:agent',
	input: v.object({
		agent_id: text_schema,
		name: name_schema,
		instructions: name_schema,
		task: name_schema,
	}),
	run: async (context, { agent_id, ...change }) => {
		found(
			await update_agent(
				context.db,
				context.workspace_id,
				agent_id,
				change,
				context.author,
			),
		);
		await context.audit({
			action: 'agent.saved',
			message: `Changed agent ${change.name}.`,
			entities: [
				{
					type: 'agent',
					id: agent_id,
					label: change.name,
					role: 'primary',
				},
			],
			data: { created: false },
		});

		return { agent_id };
	},
});

export const agents_run = define_operation({
	name: 'agents.run',
	kind: 'write',
	summary:
		'Starts a run of a saved agent’s task. Returns the run’s ID at once.',
	permission: 'run:agent',
	input: v.object({ agent_id: id_schema, model_id: text_schema }),
	run: async (context, { agent_id, model_id }) => {
		const run_id = await queue_run(context.db, context.workspace_id, {
			agent_id,
			model_id,
		});

		await context.audit(
			run_action('run.queued', run_id, { model_id, from: 'agent' }),
		);

		return { run_id };
	},
});
