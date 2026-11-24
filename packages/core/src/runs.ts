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
import type { WorkflowStep } from '@werkerai/domain';
import { answers_text } from '@werkerai/rules';
import { run_model_connection } from './connections.ts';
import type { Database } from './database.ts';
import { is_id } from './ids.ts';
import { known_time_zone } from './run-reads.ts';
import { prepare_workflow_request } from './workflow-request.ts';

/**
 * Queues one agent run (instructions), a workflow (steps), a saved
 * workflow (`workflow_id`), or a workflow generated from a
 * description. A workflow without instructions is described by its
 * step names; a saved one by what it was made from. The run uses the
 * tenant's oldest connection that offers the model.
 */
export async function queue_run(
	db: Database,
	tenant_id: string,
	input: {
		model_id: string;
		instructions?: string;
		steps?: readonly WorkflowStep[];
		/** Generate the workflow's steps from this description. */
		describe?: string;
		/** Run this saved workflow, with its agents as they are now. */
		workflow_id?: string;
		/** Run this saved agent with its current task and instructions. */
		agent_id?: string;
		/**
		 * The viewer's IANA time zone, kept with a described run so work
		 * that repeats gets a schedule in their own time.
		 */
		time_zone?: string;
	},
) {
	if (input.workflow_id && input.agent_id)
		throw new TypeError('Choose an agent or a workflow, not both.');
	let run;

	if (input.agent_id)
		run = await prepare_agent_run(
			db,
			tenant_id,
			input.model_id,
			input.agent_id,
		);
	else if (input.workflow_id)
		run = await prepare_saved_run(db, tenant_id, {
			model_id: input.model_id,
			workflow_id: input.workflow_id,
		});
	else run = prepare_run(input);
	const connections = await list_connections(db, tenant_id);

	if (!connections.length)
		throw new Error('Tenant has no connection.');

	const connection_id = await run_model_connection(
		db,
		tenant_id,
		run.model_id,
	);

	// Only a zone both the browser and Postgres know is kept.
	const zone = input.time_zone?.trim();

	return insert_run(db, tenant_id, {
		...run,
		connection_id,
		time_zone: zone && known_time_zone(zone) === zone ? zone : null,
	});
}

async function prepare_agent_run(
	db: Database,
	tenant_id: string,
	model: string,
	agent_id: string,
) {
	const model_id = model.trim();

	if (!model_id) throw new TypeError('A model is required.');

	const agent = is_id(agent_id)
		? await db_get_agent(db, tenant_id, agent_id)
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
	tenant_id: string,
	run_id: string,
) {
	const run = is_id(run_id)
		? await db_get_run(db, tenant_id, run_id)
		: undefined;

	if (!run) throw new TypeError('No such run.');

	// Run again would queue its prompt as plain work and write no team.
	if (run.is_team_setup)
		throw new TypeError(
			'This run set up a team. Set the team up again from its page.',
		);

	if (run.agent_id)
		return queue_run(db, tenant_id, {
			model_id: run.model_id,
			agent_id: run.agent_id,
		});

	if (run.workflow_id)
		return queue_run(db, tenant_id, {
			model_id: run.model_id,
			workflow_id: run.workflow_id,
		});
	// Older explicit runs have no saved definition. Repeat their snapshot,
	// not the generator. An unfinished/failed generation cannot be rerun yet.
	const workflow = await load_run_workflow(db, tenant_id, run_id);

	if (run.is_workflow && !workflow)
		throw new TypeError('This run has no definition yet.');

	return queue_run(db, tenant_id, {
		model_id: run.model_id,
		instructions: run.instructions,
		steps: workflow?.steps,
	});
}

export function cancel_run(
	db: Database,
	tenant_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return Promise.resolve(false);

	return db_cancel_run(db, tenant_id, run_id);
}

/**
 * Archives the finished runs among `run_ids`, so lists of runs leave
 * them out; nothing is deleted. Returns the IDs it archived.
 */
export function archive_runs(
	db: Database,
	tenant_id: string,
	run_ids: readonly string[],
) {
	const ids = [...new Set(run_ids.filter(is_id))];

	if (!ids.length) return Promise.resolve([]);

	return db_archive_runs(db, tenant_id, ids);
}

/** Puts an archived run back in lists of runs. */
export function restore_run(
	db: Database,
	tenant_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return Promise.resolve(false);

	return db_restore_run(db, tenant_id, run_id);
}

async function prepare_saved_run(
	db: Database,
	tenant_id: string,
	input: { model_id: string; workflow_id: string },
) {
	const model_id = input.model_id.trim();

	if (!model_id) throw new TypeError('A model is required.');

	const saved = is_id(input.workflow_id)
		? await workflow_snapshot(db, tenant_id, input.workflow_id)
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
	tenant_id: string,
	run_id: string,
	answer: string,
	resumes: number,
) {
	const text = answer.trim();

	if (!text) throw new TypeError('An answer is required.');

	if (!is_id(run_id)) return false;

	return db_answer_run(db, tenant_id, run_id, text, resumes);
}

/**
 * Gives a run whose creation stopped for details the person's answers,
 * one per question in the order asked, and queues it again; creation
 * starts over with them. False when the run is not waiting for them.
 * Throws a TypeError when an answer is missing.
 */
export async function answer_creation(
	db: Database,
	tenant_id: string,
	run_id: string,
	answers: readonly string[],
	resumes: number,
) {
	if (!is_id(run_id)) return false;

	const run = await db_get_run(db, tenant_id, run_id);

	if (run?.status !== 'needs_input' || !run.questions?.length)
		return false;

	return db_answer_run(
		db,
		tenant_id,
		run_id,
		answers_text(run.questions, answers),
		resumes,
	);
}
