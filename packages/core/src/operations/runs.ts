import type { RunPicksInput } from '@werkerai/domain';
import * as v from 'valibot';
import { refused_picks } from '../access/mention-rights.ts';
import { rerun_action, run_action } from '../audit.ts';
import {
	get_run,
	list_runs_page,
	list_step_results,
	read_run_events,
} from '../runs/reads.ts';
import { cancel_run, queue_run, rerun_run } from '../runs/runs.ts';
import { define_operation, found, OperationError } from './define.ts';
import {
	id_schema,
	list_query_schema,
	text_schema,
	time_zone_schema,
} from './schemas.ts';

const inactive_message = 'This run is no longer active.';

export const runs_list = define_operation({
	name: 'runs.list',
	kind: 'read',
	summary:
		'One page of the runs that are not archived, searched, filtered and sorted.',
	permission: 'view:run',
	input: list_query_schema,
	run: ({ db, workspace_id }, query) =>
		list_runs_page(db, workspace_id, query),
});

export const runs_get = define_operation({
	name: 'runs.get',
	kind: 'read',
	summary:
		'One run: its status, its result or error, and what it is waiting for.',
	permission: 'view:run',
	input: v.object({ run_id: id_schema }),
	run: async ({ db, workspace_id }, { run_id }) =>
		found(await get_run(db, workspace_id, run_id)),
});

export const runs_steps = define_operation({
	name: 'runs.steps',
	kind: 'read',
	summary: 'A run’s step reports, oldest first, each with its files.',
	permission: 'view:run',
	input: v.object({ run_id: id_schema }),
	run: ({ db, workspace_id }, { run_id }) =>
		list_step_results(db, workspace_id, run_id),
});

export const runs_events = define_operation({
	name: 'runs.events',
	kind: 'read',
	summary:
		'What a run has done since an event, and how it stands now. Ask again with the last event’s ID to follow it.',
	permission: 'view:run',
	input: v.object({
		run_id: id_schema,
		after: v.optional(
			v.pipe(v.number(), v.integer(), v.minValue(0)),
			0,
		),
	}),
	run: async ({ db, workspace_id }, { run_id, after }) => {
		const { events, run } = await read_run_events(
			db,
			workspace_id,
			run_id,
			after,
		);

		return { events, run: found(run) };
	},
});

const picked_ids = v.optional(
	v.pipe(v.array(text_schema), v.maxLength(50)),
	[],
);

const refusals = {
	connections: 'Your role cannot use connections here.',
	agents: 'Your role cannot run saved agents.',
	workflows: 'Your role cannot run saved workflows.',
	projects: 'Your role cannot open projects.',
	starters: 'Your role cannot make a team from a starter.',
} as const;

/** A schedule as an audit event has it: `every:hour:minute:weekday`. */
const schedule_text = (
	schedule: NonNullable<RunPicksInput['schedule']>,
) =>
	`${schedule.every}:${schedule.hour}:${schedule.minute}:${schedule.weekday}`;

/** What a described run's audit event says of what was picked. */
const picks_data = (picks: RunPicksInput) => ({
	...(picks.project_id && { project_id: picks.project_id }),
	...(picks.starter_id && { starter_id: picks.starter_id }),
	...(picks.kind && { kind: picks.kind }),
	...(picks.now && { now: true }),
	...(picks.schedule && { schedule: schedule_text(picks.schedule) }),
	mentioned:
		(picks.connection_ids?.length ?? 0) +
		(picks.agent_ids?.length ?? 0) +
		(picks.workflow_ids?.length ?? 0),
});

export const runs_start = define_operation({
	name: 'runs.start',
	kind: 'write',
	summary:
		'Starts work from a description: Werker makes an agent, workflow or factory for it and runs it. Returns the run’s ID at once. It starts without asking anything unless `shape` is true.',
	permission: 'run:workflow',
	input: v.object({
		description: text_schema,
		model_id: text_schema,
		// So "every morning" is the person's morning.
		time_zone: v.optional(time_zone_schema, ''),
		/** Ask the person questions and for a brief's approval first. */
		shape: v.optional(v.boolean(), false),
		connection_ids: picked_ids,
		agent_ids: picked_ids,
		workflow_ids: picked_ids,
		project_id: v.optional(text_schema),
		// A starter to make the team from.
		starter_id: v.optional(text_schema),
		kind: v.optional(v.picklist(['agent', 'workflow', 'factory'])),
		/** Start at once, even when `shape` is asked for. */
		now: v.optional(v.boolean(), false),
		schedule: v.optional(
			v.object({
				every: v.picklist(['hour', 'day', 'week']),
				hour: v.number(),
				minute: v.number(),
				weekday: v.number(),
			}),
		),
		/**
		 * Files to work from, each with its bytes as base64. They are put
		 * in /work/attachments; the planner sees images and text.
		 */
		attachments: v.optional(
			v.array(
				v.object({
					name: text_schema,
					media_type: v.string(),
					content: v.string(),
				}),
			),
			[],
		),
	}),
	run: async (context, input) => {
		const {
			description,
			model_id,
			time_zone,
			shape,
			attachments,
			...picks
		} = input;

		const [refused] = refused_picks(context.membership, picks);

		if (refused)
			throw new OperationError('refused', refusals[refused]);

		const planner =
			shape && context.membership.run_preferences?.new_planning_model;

		const run_id = await queue_run(context.db, context.workspace_id, {
			...(planner && {
				planning_model_id: planner === 'run' ? model_id : planner,
			}),
			model_id,
			describe: description,
			shape,
			time_zone,
			picks,
			attachments,
		});

		await context.audit(
			run_action('run.queued', run_id, {
				model_id,
				from: 'description',
				...picks_data(picks),
				...(attachments.length > 0 && {
					attachments: attachments.length,
				}),
			}),
		);

		return { run_id };
	},
});

export const runs_rerun = define_operation({
	name: 'runs.rerun',
	kind: 'write',
	summary:
		'Runs a run’s saved work again, as it is now, with the same model.',
	permission: 'view:run',
	input: v.object({ run_id: id_schema }),
	run: async (context, { run_id }) => {
		const { db, workspace_id } = context;
		const run = found(await get_run(db, workspace_id, run_id));

		context.require(run.is_workflow ? 'run:workflow' : 'run:agent');

		const queued = await rerun_run(db, workspace_id, run_id);

		// Names the run it repeats: a rerun after a failure is a time a
		// person stepped in on the run that failed.
		await context.audit(rerun_action(queued, run));

		return { run_id: queued };
	},
});

export const runs_cancel = define_operation({
	name: 'runs.cancel',
	kind: 'write',
	summary:
		'Stops a run. Its definition and what it has produced are kept.',
	permission: 'update:run',
	input: v.object({ run_id: id_schema }),
	run: async (context, { run_id }) => {
		if (!(await cancel_run(context.db, context.workspace_id, run_id)))
			throw new OperationError('conflict', inactive_message);

		await context.audit(run_action('run.cancelled', run_id));

		return { run_id };
	},
});
