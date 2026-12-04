import {
	answer_run as db_answer_run,
	archive_runs as db_archive_runs,
	cancel_run as db_cancel_run,
	get_agent as db_get_agent,
	get_run as db_get_run,
	restore_run as db_restore_run,
	insert_run,
	list_connections,
	load_run_workflow,
	workflow_snapshot,
} from '@werkerai/db';
import type {
	AttachmentInput,
	RunPicksInput,
	WorkflowStep,
} from '@werkerai/domain';
import { run_model_connection } from '../connections/connections.ts';
import type { Database } from '../database.ts';
import { is_id } from '../ids.ts';
import { resolve_picks } from '../picks.ts';
import { prepare_attachments } from './attachments.ts';
import { known_time_zone } from './reads.ts';
import { prepare_workflow_request } from './workflow-request.ts';

/**
 * Queues one agent run (instructions), a workflow (steps), a saved
 * workflow (`workflow_id`), or a workflow generated from a
 * description. A workflow without instructions is described by its
 * step names; a saved one by what it was made from. The run uses the
 * workspace's oldest connection that offers the model.
 */
export async function queue_run(
	db: Database,
	workspace_id: string,
	input: {
		model_id: string;
		instructions?: string;
		steps?: readonly WorkflowStep[];
		/** Generate the workflow's steps from this description. */
		describe?: string;
		/**
		 * Shape described work with the person first: questions with
		 * recommended answers, then a brief they approve. Without it the
		 * work is planned from the description at once.
		 */
		shape?: boolean;
		planning_model_id?: string;
		/** Run this saved workflow, with its agents as they are now. */
		workflow_id?: string;
		/** Run this saved agent with its current task and instructions. */
		agent_id?: string;
		/**
		 * The viewer's IANA time zone, kept with a described run so work
		 * that repeats gets a schedule in their own time.
		 */
		time_zone?: string;
		/**
		 * What the person picked beside the description: things to use,
		 * what to make, whether to start without shaping, a schedule.
		 * Checked against the workspace here; only described work takes it.
		 */
		picks?: RunPicksInput;
		/** Files sent with described work; checked here. */
		attachments?: readonly AttachmentInput[];
	},
) {
	if (input.workflow_id && input.agent_id)
		throw new TypeError('Choose an agent or a workflow, not both.');
	let run;

	if (input.agent_id)
		run = await prepare_agent_run(
			db,
			workspace_id,
			input.model_id,
			input.agent_id,
		);
	else if (input.workflow_id)
		run = await prepare_saved_run(db, workspace_id, {
			model_id: input.model_id,
			workflow_id: input.workflow_id,
		});
	else run = prepare_run(input);
	const connections = await list_connections(db, workspace_id);

	if (!connections.length)
		throw new Error('Workspace has no connection.');

	const connection_id = await run_model_connection(
		db,
		workspace_id,
		run.model_id,
	);

	// Only a zone both the browser and Postgres know is kept.
	const zone = input.time_zone?.trim();

	const time_zone =
		zone && known_time_zone(zone) === zone ? zone : null;

	const picks = run.generate
		? await resolve_picks(db, workspace_id, input.picks, time_zone)
		: null;

	if (input.attachments?.length && !run.generate)
		throw new TypeError('Only described work takes attachments.');

	const attachments = await prepare_attachments(
		db,
		input.attachments ?? [],
	);

	return insert_run(db, workspace_id, {
		...run,
		...(run.generate &&
			input.planning_model_id && {
				planning_model_id: input.planning_model_id,
			}),
		// `/now` starts with the planner's defaults, without shaping.
		shape: run.generate && !!input.shape && !picks?.now,
		connection_id,
		time_zone,
		picks,
		project_id: picks?.project?.id ?? null,
		attachments,
	});
}

async function prepare_agent_run(
	db: Database,
	workspace_id: string,
	model: string,
	agent_id: string,
) {
	const model_id = model.trim();

	if (!model_id) throw new TypeError('A model is required.');

	const agent = is_id(agent_id)
		? await db_get_agent(db, workspace_id, agent_id)
		: undefined;

	if (!agent) throw new TypeError('No such agent.');

	const instructions = prepare_workflow_request(
		agent.task || agent.instructions,
	).instructions;

	return {
		model_id,
		instructions,
		agent_id,
		generate: false,
		workflow: {
			// What the agent was shaped with goes to every run of it.
			...(agent.brief && { brief: agent.brief }),
			steps: [
				{
					name: agent.name,
					instructions,
					agent: {
						id: agent.id,
						name: agent.name,
						instructions: agent.instructions,
					},
				},
			],
		},
	};
}

/** Starts a new execution of the saved definition, never regenerating it. */
export async function rerun_run(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	const run = is_id(run_id)
		? await db_get_run(db, workspace_id, run_id)
		: undefined;

	if (!run) throw new TypeError('No such run.');

	// Run again would queue its prompt as plain work and propose nothing.
	if (run.is_starter_change)
		throw new TypeError(
			'This run proposed a change by asking. Ask for the change again on its page.',
		);

	if (run.agent_id)
		return queue_run(db, workspace_id, {
			model_id: run.model_id,
			agent_id: run.agent_id,
		});

	if (run.workflow_id)
		return queue_run(db, workspace_id, {
			model_id: run.model_id,
			workflow_id: run.workflow_id,
		});
	// Older explicit runs have no saved definition. Repeat their snapshot,
	// not the generator. An unfinished/failed generation cannot be rerun yet.
	const workflow = await load_run_workflow(db, workspace_id, run_id);

	if (run.is_workflow && !workflow)
		throw new TypeError('This run has no definition yet.');

	return queue_run(db, workspace_id, {
		model_id: run.model_id,
		instructions: run.instructions,
		steps: workflow?.steps,
	});
}

export function cancel_run(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return Promise.resolve(false);

	return db_cancel_run(db, workspace_id, run_id);
}

/**
 * Archives the finished runs among `run_ids`, so lists of runs leave
 * them out; nothing is deleted. Returns the IDs it archived.
 */
export function archive_runs(
	db: Database,
	workspace_id: string,
	run_ids: readonly string[],
) {
	const ids = [...new Set(run_ids.filter(is_id))];

	if (!ids.length) return Promise.resolve([]);

	return db_archive_runs(db, workspace_id, ids);
}

/** Puts an archived run back in lists of runs. */
export function restore_run(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return Promise.resolve(false);

	return db_restore_run(db, workspace_id, run_id);
}

async function prepare_saved_run(
	db: Database,
	workspace_id: string,
	input: { model_id: string; workflow_id: string },
) {
	const model_id = input.model_id.trim();

	if (!model_id) throw new TypeError('A model is required.');

	const saved = is_id(input.workflow_id)
		? await workflow_snapshot(db, workspace_id, input.workflow_id)
		: undefined;

	if (!saved) throw new TypeError('No such workflow.');

	if (!saved.snapshot.steps.length)
		throw new TypeError('The workflow has no steps.');

	return {
		model_id,
		instructions: prepare_workflow_request(
			saved.description || saved.name,
		).instructions,
		workflow: saved.snapshot,
		generate: false,
		workflow_id: input.workflow_id,
	};
}

function prepare_run(input: {
	model_id: string;
	instructions?: string;
	steps?: readonly WorkflowStep[];
	describe?: string;
}) {
	const model_id = input.model_id.trim();

	if (!model_id) throw new TypeError('A model is required.');
	const description = input.describe?.trim();

	if (description) {
		if (input.steps?.length) {
			throw new TypeError('Give steps or a description, not both.');
		}

		return {
			model_id,
			instructions:
				prepare_workflow_request(description).instructions,
			workflow: null,
			generate: true,
		};
	}

	const steps = (input.steps ?? []).map((step) => ({
		...step,
		name: step.name.trim(),
		instructions: step.instructions.trim(),
	}));

	for (const step of steps) {
		if (!step.name || !step.instructions) {
			throw new TypeError('Each step needs a name and instructions.');
		}
	}

	const workflow = steps.length ? { steps } : null;

	const instructions =
		input.instructions?.trim() ||
		(workflow
			? `Workflow: ${steps.map((step) => step.name).join(' -> ')}`
			: '');

	const request = prepare_workflow_request(instructions);

	return {
		model_id,
		instructions: request.instructions,
		workflow,
		generate: false,
	};
}

/**
 * Gives a run that stopped for input the user's answer and queues it
 * again; the step that asked starts over with the answer. False when
 * the run is not waiting for input.
 */
export async function answer_run(
	db: Database,
	workspace_id: string,
	run_id: string,
	answer: string,
	resumes: number,
) {
	const text = answer.trim();

	if (!text) throw new TypeError('An answer is required.');

	if (!is_id(run_id)) return false;

	return db_answer_run(db, workspace_id, run_id, text, resumes);
}
