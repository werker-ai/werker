import {
	create_db,
	answer_run as db_answer_run,
	cancel_run as db_cancel_run,
	get_agent as db_get_agent,
	get_run as db_get_run,
	get_run_file as db_get_run_file,
	list_runs as db_list_runs,
	list_step_results as db_list_step_results,
	read_run_events as db_read_run_events,
	insert_run,
	list_connections,
	load_run_workflow,
	local_app_url,
	read_instance_settings,
	read_run_overview,
	run_events_channel,
	tenant_id_by_name,
	tenant_runs_channel,
	workflow_snapshot,
	type Db,
} from '@werkerai/db';
import type { RunStatus, WorkflowStep } from '@werkerai/domain';
import { run_model_connection } from './connections.ts';
import { is_id } from './ids.ts';
import { wakes } from './wakes.ts';
import { prepare_workflow_request } from './workflow-request.ts';

export type Database = Db;

/** Opens the app's database connection (restricted role). */
export function connect_database(url?: string): Database {
	return create_db(url || local_app_url(process.env.POSTGRES_PORT));
}

/** For operator scripts: a tenant ID from its name, or null. */
export function resolve_tenant(db: Database, name: string) {
	return tenant_id_by_name(db, name);
}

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
	return insert_run(db, tenant_id, {
		...run,
		connection_id,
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

export function list_runs(db: Database, tenant_id: string) {
	return db_list_runs(db, tenant_id);
}

export function get_run(
	db: Database,
	tenant_id: string,
	run_id: string,
) {
	return db_get_run(db, tenant_id, run_id);
}

export function read_run_events(
	db: Database,
	tenant_id: string,
	run_id: string,
	after: number,
) {
	return db_read_run_events(db, tenant_id, run_id, after);
}

/**
 * Calls `wake` when the run publishes an event or changes status, and
 * after a reconnect (when notifications may have been missed).
 */
export function watch_run(
	db: Database,
	run_id: string,
	wake: () => void,
) {
	return db.listen(run_events_channel, (payload) => {
		if (payload === undefined || payload === run_id) wake();
	});
}

/**
 * What `read` returns for a tenant, again each time one of its runs
 * changes: a run is queued, changes status, gets its agent or
 * workflow, or finishes a step. A notification only wakes the read;
 * everything sent comes from a query under the tenant's row-level
 * security, and only when it differs from the last one sent. Ends
 * when `signal` aborts.
 */
async function* follow_tenant_runs<T>(
	db: Database,
	tenant_id: string,
	read: () => Promise<T>,
	options: { signal?: AbortSignal; fallback_ms?: number },
) {
	let last: string | undefined;
	const changes = wakes(
		(wake) =>
			db.listen(tenant_runs_channel, (payload) => {
				if (payload === undefined || payload === tenant_id) wake();
			}),
		options,
	);
	for await (const _ of changes) {
		const value = await read();
		// A fallback wake, or a change that does not show in this read.
		const snapshot = JSON.stringify(value);
		if (snapshot === last) continue;
		last = snapshot;
		yield value;
	}
}

/** The tenant's latest runs, again each time one of them changes. */
export function follow_runs(
	db: Database,
	tenant_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	return follow_tenant_runs(
		db,
		tenant_id,
		() => db_list_runs(db, tenant_id),
		options,
	);
}

/** A time zone Postgres and the browser both know, else UTC. */
function known_time_zone(time_zone: string) {
	try {
		return new Intl.DateTimeFormat('en', {
			timeZone: time_zone,
		}).resolvedOptions().timeZone;
	} catch {
		return 'UTC';
	}
}

/**
 * The tenant's runs in numbers (per day in `time_zone`, the last 7
 * days, and saved workflows and agents by latest run), again each
 * time one of its runs changes.
 */
export function follow_run_overview(
	db: Database,
	tenant_id: string,
	time_zone: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	const zone = known_time_zone(time_zone);
	return follow_tenant_runs(
		db,
		tenant_id,
		() => read_run_overview(db, tenant_id, zone),
		options,
	);
}

/**
 * Whether a run has stopped: done, failed, cancelled, or waiting for input.
 * Nothing changes after that until someone acts on it.
 */
export function is_finished(status: RunStatus) {
	return (
		status === 'done' ||
		status === 'failed' ||
		status === 'cancelled' ||
		status === 'needs_input'
	);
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
) {
	const text = answer.trim();
	if (!text) throw new TypeError('An answer is required.');
	if (!is_id(run_id)) return false;
	return db_answer_run(db, tenant_id, run_id, text);
}

/** Every step report of a run, oldest first, with its files. */
export async function list_step_results(
	db: Database,
	tenant_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return [];
	return db_list_step_results(db, tenant_id, run_id);
}

/** One of a run's files with its content; undefined if absent. */
export async function get_run_file(
	db: Database,
	tenant_id: string,
	run_id: string,
	file_id: string,
) {
	if (!is_id(run_id) || !is_id(file_id)) return undefined;
	return db_get_run_file(db, tenant_id, run_id, file_id);
}

/** A run's workflow steps (generated or given), or null. */
export function get_run_workflow(
	db: Database,
	tenant_id: string,
	run_id: string,
) {
	return load_run_workflow(db, tenant_id, run_id);
}

/** The instance's operator-set settings (read-only for the app). */
export function instance_settings(db: Database) {
	return read_instance_settings(db);
}
