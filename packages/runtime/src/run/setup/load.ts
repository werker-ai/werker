import { open_secret, secret_context } from '@werkerai/connections';
import {
	get_run_for_execution,
	type RunForExecution,
} from '@werkerai/db';
import { factory_model_connection } from '../../factory-model.ts';
import type { RunScope } from '../scope.ts';

/** The run to execute and the opened key of its model's connection. */
export type RunModel = { run: RunForExecution; key: string };

/**
 * Loads the run as its workspace sees it and opens its model's key.
 * Throws when the run cannot be executed: not visible, its factory
 * model no longer allowed, or its connection without a key.
 */
export async function load_run(scope: RunScope): Promise<RunModel> {
	const { db, workspace_id, run_id } = scope;
	const run = await get_run_for_execution(db, workspace_id, run_id);

	if (!run) throw new Error('Run not visible to its workspace');

	// Factory requests may wait in the queue after their model or its
	// bound connection has been revoked. Never silently switch bindings.
	if (run.factory_run)
		await factory_model_connection(
			db,
			workspace_id,
			run.model_id,
			run.connection_id,
		);

	if (!run.secret_id || !run.sealed) {
		throw new Error("The run's connection has no key");
	}

	// Decrypted only here, for this run; never stored or logged.
	const key = open_secret(
		scope.master_key,
		run.sealed,
		secret_context(workspace_id, run.secret_id),
	);

	return { run, key };
}
