import { adapter_offers_model } from '@werkerai/connections';
import {
	create_db,
	get_run as db_get_run,
	list_runs as db_list_runs,
	read_run_events as db_read_run_events,
	default_connection,
	dev_tenant_id,
	insert_run,
	local_app_url,
	run_events_channel,
	type Db,
} from '@werkerai/db';
import type { RunStatus, WorkflowStep } from '@werkerai/domain';
import { prepare_workflow_request } from './workflow-request.ts';

export type Database = Db;

/** Opens the app's database connection (restricted role). */
export function connect_database(url?: string): Database {
	return create_db(url || local_app_url(process.env.POSTGRES_PORT));
}

/** Spike stand-in for sign-in: a tenant ID from its name, or null. */
export function resolve_dev_tenant(db: Database, name: string) {
	return dev_tenant_id(db, name);
}

/**
 * Queues one agent run (instructions), a workflow (steps), or a
 * workflow generated from a description. A workflow without
 * instructions is described by its step names. The run uses the
 * tenant's default connection, which must offer the model.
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
	},
) {
	const run = prepare_run(input);
	const connection = await default_connection(db, tenant_id);
	if (!connection) throw new Error('Tenant has no connection.');
	if (!adapter_offers_model(connection.adapter, run.model_id)) {
		throw new TypeError(
			`The ${connection.adapter} connection does not offer model ${run.model_id}.`,
		);
	}
	return insert_run(db, tenant_id, {
		...run,
		connection_id: connection.id,
	});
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
