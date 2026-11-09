import { adapter_offers_model } from '@werkerai/connections';
import {
	create_db,
	get_run as db_get_run,
	list_runs as db_list_runs,
	read_run_events as db_read_run_events,
	insert_run,
	list_connections,
	load_run_workflow,
	local_app_url,
	read_instance_settings,
	run_events_channel,
	tenant_id_by_name,
	workflow_snapshot,
	type Db,
} from '@werkerai/db';
import type { RunStatus, WorkflowStep } from '@werkerai/domain';
import { is_id } from './ids.ts';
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
	},
) {
	const run = input.workflow_id
		? await prepare_saved_run(db, tenant_id, {
				model_id: input.model_id,
				workflow_id: input.workflow_id,
			})
		: prepare_run(input);
	const connections = await list_connections(db, tenant_id);
	if (!connections.length)
		throw new Error('Tenant has no connection.');
	// The oldest connection whose adapter offers the model.
	const connection = connections.find((candidate) =>
		adapter_offers_model(candidate.adapter, run.model_id),
	);
	if (!connection) {
		throw new TypeError(
			`No connection offers model ${run.model_id}.`,
		);
	}
	return insert_run(db, tenant_id, {
		...run,
		connection_id: connection.id,
	});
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

export function is_finished(status: RunStatus) {
	return status === 'done' || status === 'failed';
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
