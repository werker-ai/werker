import { list_query_schema } from '#lib/list-query.js';
import { workflows_copy } from '#lib/messaging.js';
import {
	time_zone_schema,
	workflow_step_schema,
} from '#lib/remote-schemas.js';
import { audit, audit_run, short } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	checked_form,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { command, form, query } from '$app/server';
import { redirect } from '@sveltejs/kit';
import {
	create_agent as core_create_agent,
	create_workflow as core_create_workflow,
	delete_schedule as core_delete_schedule,
	discard_equipment as core_discard_equipment,
	get_agent as core_get_agent,
	get_schedule as core_get_schedule,
	get_workflow as core_get_workflow,
	save_schedule as core_save_schedule,
	save_workflow as core_save_workflow,
	update_agent as core_update_agent,
	list_agents,
	list_agents_page,
	list_workflows_page,
	queue_run,
} from '@werkerai/core';
import type { AuditEntity } from '@werkerai/domain';
import * as v from 'valibot';

/** One page of the active workspace's saved workflows, searched and sorted in the database. */
export const get_workflows_page = query(list_query_schema, (list) => {
	const membership = membership_for('view:workflow');

	return list_workflows_page(db, membership.workspace_id, list);
});

/** One saved workflow with its steps and latest runs; 404 if absent. */
export const get_workflow = query(v.string(), async (id) => {
	const membership = membership_for('view:workflow');

	return found(
		await core_get_workflow(db, membership.workspace_id, id),
	);
});

/** The active workspace's saved agents, newest first. */
export const get_agents = query(() => {
	const membership = membership_for('view:agent');

	return list_agents(db, membership.workspace_id);
});

/** One page of the active workspace's saved agents, searched and sorted in the database. */
export const get_agents_page = query(list_query_schema, (list) => {
	const membership = membership_for('view:agent');

	return list_agents_page(db, membership.workspace_id, list);
});

/** One saved agent and the workflows using it; 404 if absent. */
export const get_agent = query(v.string(), async (id) => {
	const membership = membership_for('view:agent');

	return found(await core_get_agent(db, membership.workspace_id, id));
});

/** Runs a saved workflow with its agents as they are now, then opens the run. */
export const run_workflow = form(
	v.object({
		workflow_id: v.pipe(v.string(), v.minLength(1)),
		model_id: v.pipe(v.string(), v.minLength(1)),
	}),
	async ({ workflow_id, model_id }) => {
		const membership = membership_for('run:workflow');

		const run_id = await checked_form(() =>
			queue_run(db, membership.workspace_id, {
				model_id,
				workflow_id,
			}),
		);

		await audit_run(membership.workspace_id, run_id, 'run.queued', {
			model_id,
			from: 'workflow',
		});

		redirect(303, `/runs/${run_id}`);
	},
);

/** Runs a saved agent's task with its current standing instructions. */
export const run_agent = form(
	v.object({
		agent_id: v.string(),
		model_id: v.pipe(v.string(), v.minLength(1)),
	}),
	async ({ agent_id, model_id }) => {
		const membership = membership_for('run:agent');

		const run_id = await checked_form(() =>
			queue_run(db, membership.workspace_id, { agent_id, model_id }),
		);

		await audit_run(membership.workspace_id, run_id, 'run.queued', {
			model_id,
			from: 'agent',
		});

		redirect(303, `/runs/${run_id}`);
	},
);

/** Changes an agent's name, task and standing instructions. */
export const update_agent = form(
	v.object({
		agent_id: v.pipe(v.string(), v.minLength(1)),
		name: v.pipe(v.string(), v.trim(), v.minLength(1)),
		instructions: v.pipe(v.string(), v.trim(), v.minLength(1)),
		task: v.pipe(v.string(), v.trim(), v.minLength(1)),
	}),
	async ({ agent_id, name, instructions, task }) => {
		const membership = membership_for('update:agent');

		found(
			await checked_form(() =>
				core_update_agent(
					db,
					membership.workspace_id,
					agent_id,
					{ name, instructions, task },
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
			action: 'agent.saved',
			message: `Changed agent ${name}.`,
			entities: [
				{ type: 'agent', id: agent_id, label: name, role: 'primary' },
			],
			data: { created: false },
		});
		void get_agent(agent_id).refresh();
	},
);

/** Renames an agent; its instructions and task stay as saved. */
export const rename_agent = command(
	v.object({
		agent_id: v.pipe(v.string(), v.minLength(1)),
		name: v.pipe(v.string(), v.trim(), v.minLength(1)),
	}),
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

// A schedule belongs to one saved workflow or one saved agent.
const schedule_target = v.union([
	v.object({ workflow_id: v.string() }),
	v.object({ agent_id: v.string() }),
]);

type ScheduleTargetInput = v.InferOutput<typeof schedule_target>;

const is_workflow_target = (
	target: ScheduleTargetInput,
): target is { workflow_id: string } => 'workflow_id' in target;

/** Schedules follow the saved item: viewing and changing it. */
const schedule_membership = (
	target: ScheduleTargetInput,
	action: 'view' | 'update',
) =>
	membership_for(
		is_workflow_target(target)
			? `${action}:workflow`
			: `${action}:agent`,
	);

/** A schedule as an audit entity, when it had one. */
const schedule_entities = (id: string | undefined): AuditEntity[] =>
	id
		? [{ type: 'schedule', id, label: short(id), role: 'primary' }]
		: [];

/** The workflow or agent a schedule belongs to, as an audit entity. */
const schedule_owner = (target: ScheduleTargetInput): AuditEntity =>
	is_workflow_target(target)
		? {
				type: 'workflow',
				id: target.workflow_id,
				label: short(target.workflow_id),
			}
		: {
				type: 'agent',
				id: target.agent_id,
				label: short(target.agent_id),
			};

/** When a saved workflow or agent runs by itself; null when it does not. */
export const get_schedule = query(schedule_target, (target) => {
	const membership = schedule_membership(target, 'view');

	return core_get_schedule(db, membership.workspace_id, target);
});

/** Sets when a saved workflow or agent runs by itself. */
export const save_schedule = command(
	v.object({
		target: schedule_target,
		model_id: v.pipe(v.string(), v.minLength(1)),
		every: v.picklist(['hour', 'day', 'week']),
		minute: v.number(),
		hour: v.number(),
		weekday: v.number(),
		time_zone: time_zone_schema,
		enabled: v.boolean(),
	}),
	async ({ target, ...schedule }) => {
		const membership = schedule_membership(target, 'update');

		const saved = found(
			await checked(() =>
				core_save_schedule(
					db,
					membership.workspace_id,
					target,
					schedule,
				),
			),
		);

		const owner = schedule_owner(target);

		await audit(membership.workspace_id, {
			action: 'schedule.saved',
			message: `${schedule.enabled ? 'Set' : 'Paused'} the schedule of ${owner.type} ${owner.label}.`,
			entities: [
				{
					type: 'schedule',
					id: saved.id,
					label: short(saved.id),
					role: 'primary',
				},
				owner,
			],
			data: {
				every: schedule.every,
				minute: schedule.minute,
				hour: schedule.hour,
				weekday: schedule.weekday,
				time_zone: schedule.time_zone,
				enabled: schedule.enabled,
				model_id: schedule.model_id,
			},
		});
		get_schedule(target).set(saved);
	},
);

/** Removes a schedule; the workflow or agent then runs only by hand. */
export const delete_schedule = command(
	schedule_target,
	async (target) => {
		const membership = schedule_membership(target, 'update');

		const existing = await core_get_schedule(
			db,
			membership.workspace_id,
			target,
		);

		if (
			await core_delete_schedule(db, membership.workspace_id, target)
		) {
			const owner = schedule_owner(target);

			await audit(membership.workspace_id, {
				action: 'schedule.deleted',
				message: `Removed the schedule of ${owner.type} ${owner.label}.`,
				entities: [...schedule_entities(existing?.id), owner],
			});
		}

		get_schedule(target).set(null);
	},
);

/** Creates an empty workflow and opens it in the editor. */
export const create_workflow = form(
	v.object({ name: v.optional(v.string(), '') }),
	async ({ name }) => {
		const membership = membership_for('create:workflow');

		const label = name.trim() || workflows_copy.untitled;

		const id = await checked(() =>
			core_create_workflow(
				db,
				membership.workspace_id,
				{ name: label },
				author(),
			),
		);

		await audit(membership.workspace_id, {
			action: 'workflow.saved',
			message: `Created workflow ${label}.`,
			entities: [{ type: 'workflow', id, label, role: 'primary' }],
			data: { created: true },
		});

		redirect(303, `/workflows/${id}`);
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
	async ({ workflow_id, ...workflow }) => {
		const membership = membership_for('update:workflow');

		found(
			await checked(() =>
				core_save_workflow(
					db,
					membership.workspace_id,
					workflow_id,
					workflow,
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
			action: 'workflow.saved',
			message: `Changed workflow ${workflow.name.trim()}.`,
			entities: [
				{
					type: 'workflow',
					id: workflow_id,
					label: workflow.name.trim(),
					role: 'primary',
				},
			],
			data: { created: false, steps: workflow.steps.length },
		});
		void get_workflow(workflow_id).refresh();
	},
);

/** Renames a workflow; its steps stay as saved. */
export const rename_workflow = command(
	v.object({
		workflow_id: v.string(),
		name: v.pipe(v.string(), v.trim(), v.minLength(1)),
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
	async (agent) => {
		const membership = membership_for('create:agent');

		const created = await checked(() =>
			core_create_agent(db, membership.workspace_id, agent, author()),
		);

		await audit(membership.workspace_id, {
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
		void get_agents().refresh();

		return created;
	},
);
