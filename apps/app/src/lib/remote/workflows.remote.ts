import { workflows_copy } from '#lib/messaging.js';
import { audit } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { run, run_form } from '#lib/server/api/operations.js';
import { command, form, query } from '$app/server';
import { redirect } from '@sveltejs/kit';
import {
	discard_equipment as core_discard_equipment,
	get_agent as core_get_agent,
	get_workflow as core_get_workflow,
	save_workflow as core_save_workflow,
	update_agent as core_update_agent,
	list_agents,
	list_query_schema,
	operate,
	schedule_target_schema,
	short,
	time_zone_schema,
	workflow_step_schema,
} from '@werkerai/core';
import * as v from 'valibot';

/** One page of the active workspace's saved workflows, searched and sorted in the database. */
export const get_workflows_page = query(list_query_schema, (list) =>
	run(operate.workflows_list, list),
);

/** One saved workflow with its steps and latest runs; 404 if absent. */
export const get_workflow = query(v.string(), (workflow_id) =>
	run(operate.workflows_get, { workflow_id }),
);

/** The active workspace's saved agents, newest first. */
export const get_agents = query(() => {
	const membership = membership_for('view:agent');

	return list_agents(db, membership.workspace_id);
});

/** One page of the active workspace's saved agents, searched and sorted in the database. */
export const get_agents_page = query(list_query_schema, (list) =>
	run(operate.agents_list, list),
);

/** One saved agent and the workflows using it; 404 if absent. */
export const get_agent = query(v.string(), (agent_id) =>
	run(operate.agents_get, { agent_id }),
);

const text = v.pipe(v.string(), v.minLength(1));
const trimmed = v.pipe(v.string(), v.trim(), v.minLength(1));

/** Runs a saved workflow with its agents as they are now, then opens the run. */
export const run_workflow = form(
	v.object({ workflow_id: text, model_id: text }),
	async (input) => {
		const { run_id } = await run_form(operate.workflows_run, input);

		redirect(303, `/runs/${run_id}`);
	},
);

/** Runs a saved agent's task with its current standing instructions. */
export const run_agent = form(
	v.object({ agent_id: v.string(), model_id: text }),
	async (input) => {
		const { run_id } = await run_form(operate.agents_run, input);

		redirect(303, `/runs/${run_id}`);
	},
);

/** Changes an agent's name, task and standing instructions. */
export const update_agent = form(
	v.object({
		agent_id: text,
		name: trimmed,
		instructions: trimmed,
		task: trimmed,
	}),
	async (input) => {
		await run_form(operate.agents_update, input);
		void get_agent(input.agent_id).refresh();
	},
);

/** Renames an agent; its instructions and task stay as saved. */
export const rename_agent = command(
	v.object({ agent_id: text, name: trimmed }),
	async ({ agent_id, name }) => {
		const membership = membership_for('update:agent');

		const agent = found(
			await core_get_agent(db, membership.workspace_id, agent_id),
		);

		found(
			await checked(() =>
				core_update_agent(
					db,
					membership.workspace_id,
					agent_id,
					{
						name,
						instructions: agent.instructions,
						task: agent.task,
					},
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
			action: 'agent.saved',
			message: `Renamed agent ${agent.name} to ${name}.`,
			entities: [
				{ type: 'agent', id: agent_id, label: name, role: 'primary' },
			],
			data: { created: false },
		});
		await get_agent(agent_id).refresh();
	},
);

/** Sets an agent's equipment aside; its next run works the job out again. */
export const discard_equipment = command(
	v.string(),
	async (agent_id) => {
		const membership = membership_for('update:agent');

		found(
			await core_discard_equipment(
				db,
				membership.workspace_id,
				agent_id,
			),
		);
		await audit(membership.workspace_id, {
			action: 'agent.equipment_discarded',
			message: `Set aside the equipment of agent ${short(agent_id)}.`,
			entities: [
				{
					type: 'agent',
					id: agent_id,
					label: short(agent_id),
					role: 'primary',
				},
			],
		});
		await get_agent(agent_id).refresh();
	},
);

/** When a saved workflow or agent runs by itself; null when it does not. */
export const get_schedule = query(schedule_target_schema, (target) =>
	run(operate.schedules_get, target),
);

/** Sets when a saved workflow or agent runs by itself. */
export const save_schedule = command(
	v.object({
		target: schedule_target_schema,
		model_id: text,
		every: v.picklist(['hour', 'day', 'week']),
		minute: v.number(),
		hour: v.number(),
		weekday: v.number(),
		time_zone: time_zone_schema,
		enabled: v.boolean(),
	}),
	async (input) => {
		const saved = await run(operate.schedules_save, input);

		get_schedule(input.target).set(saved);
	},
);

/** Removes a schedule; the workflow or agent then runs only by hand. */
export const delete_schedule = command(
	schedule_target_schema,
	async (target) => {
		await run(operate.schedules_delete, target);
		get_schedule(target).set(null);
	},
);

/** Creates an empty workflow and opens it in the editor. */
export const create_workflow = form(
	v.object({ name: v.optional(v.string(), '') }),
	async ({ name }) => {
		const { workflow_id } = await run(operate.workflows_create, {
			name: name.trim() || workflows_copy.untitled,
		});

		redirect(303, `/workflows/${workflow_id}`);
	},
);

/** Saves a workflow's name, description and steps from the editor. */
export const save_workflow = command(
	v.object({
		workflow_id: v.string(),
		name: v.string(),
		description: v.string(),
		steps: v.array(workflow_step_schema),
	}),
	async (input) => {
		await run(operate.workflows_save, input);
		void get_workflow(input.workflow_id).refresh();
	},
);

/** Renames a workflow; its steps stay as saved. */
export const rename_workflow = command(
	v.object({
		workflow_id: v.string(),
		name: trimmed,
		description: v.pipe(v.string(), v.trim()),
	}),
	async ({ workflow_id, name, description }) => {
		const membership = membership_for('update:workflow');

		const saved = found(
			await core_get_workflow(
				db,
				membership.workspace_id,
				workflow_id,
			),
		);

		found(
			await checked(() =>
				core_save_workflow(
					db,
					membership.workspace_id,
					workflow_id,
					{ name, description, steps: saved.steps },
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
			action: 'workflow.saved',
			message: `Renamed workflow ${saved.name} to ${name}.`,
			entities: [
				{
					type: 'workflow',
					id: workflow_id,
					label: name,
					role: 'primary',
				},
			],
			data: { created: false, steps: saved.steps.length },
		});
		await get_workflow(workflow_id).refresh();
	},
);

/** Creates an agent from the editor's picker; returns it. */
export const create_agent = command(
	v.object({ name: v.string(), instructions: v.string() }),
	async (input) => {
		const created = await run(operate.agents_create, input);

		void get_agents().refresh();

		return created;
	},
);
