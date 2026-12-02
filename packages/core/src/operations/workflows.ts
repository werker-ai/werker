import * as v from 'valibot';
import { run_action } from '../audit.ts';
import { queue_run } from '../runs/runs.ts';
import {
	create_workflow,
	get_workflow,
	list_workflows_page,
	save_workflow,
} from '../workflows.ts';
import { define_operation, found } from './define.ts';
import {
	list_query_schema,
	text_schema,
	workflow_step_schema,
} from './schemas.ts';

export const workflows_list = define_operation({
	name: 'workflows.list',
	kind: 'read',
	summary: 'One page of the saved workflows, searched and sorted.',
	permission: 'view:workflow',
	input: list_query_schema,
	run: ({ db, workspace_id }, query) =>
		list_workflows_page(db, workspace_id, query),
});

export const workflows_get = define_operation({
	name: 'workflows.get',
	kind: 'read',
	summary: 'One saved workflow with its steps and latest runs.',
	permission: 'view:workflow',
	input: v.object({ workflow_id: text_schema }),
	run: async ({ db, workspace_id }, { workflow_id }) =>
		found(await get_workflow(db, workspace_id, workflow_id)),
});

export const workflows_create = define_operation({
	name: 'workflows.create',
	kind: 'write',
	summary:
		'Saves a new workflow with no steps; add them with workflows.save.',
	permission: 'create:workflow',
	input: v.object({ name: text_schema }),
	run: async (context, { name }) => {
		const workflow_id = await create_workflow(
			context.db,
			context.workspace_id,
			{ name },
			context.author,
		);

		await context.audit({
			action: 'workflow.saved',
			message: `Created workflow ${name.trim()}.`,
			entities: [
				{
					type: 'workflow',
					id: workflow_id,
					label: name.trim(),
					role: 'primary',
				},
			],
			data: { created: true },
		});

		return { workflow_id };
	},
});

export const workflows_save = define_operation({
	name: 'workflows.save',
	kind: 'write',
	summary:
		'Replaces a saved workflow’s name, description and steps. Read it first: steps left out are removed.',
	permission: 'update:workflow',
	input: v.object({
		workflow_id: v.string(),
		name: v.string(),
		description: v.string(),
		steps: v.array(workflow_step_schema),
	}),
	run: async (context, { workflow_id, ...workflow }) => {
		found(
			await save_workflow(
				context.db,
				context.workspace_id,
				workflow_id,
				workflow,
				context.author,
			),
		);

		const label = workflow.name.trim();

		await context.audit({
			action: 'workflow.saved',
			message: `Changed workflow ${label}.`,
			entities: [
				{ type: 'workflow', id: workflow_id, label, role: 'primary' },
			],
			data: { created: false, steps: workflow.steps.length },
		});

		return { workflow_id };
	},
});

export const workflows_run = define_operation({
	name: 'workflows.run',
	kind: 'write',
	summary:
		'Starts a run of a saved workflow with its agents as they are now. Returns the run’s ID at once.',
	permission: 'run:workflow',
	input: v.object({
		workflow_id: text_schema,
		model_id: text_schema,
	}),
	run: async (context, { workflow_id, model_id }) => {
		const run_id = await queue_run(context.db, context.workspace_id, {
			workflow_id,
			model_id,
		});

		await context.audit(
			run_action('run.queued', run_id, {
				model_id,
				from: 'workflow',
			}),
		);

		return { run_id };
	},
});
