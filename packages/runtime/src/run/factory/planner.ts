import type { ModelRef } from '@earendil-works/pi-durable';
import { open_secret, secret_context } from '@werkerai/connections';
import {
	get_model_connection,
	get_planning_model,
	type RunForExecution,
} from '@werkerai/db';
import { factory_model_connection } from '../../factory-model.ts';
import { log } from '../events.ts';
import type { RunScope } from '../scope.ts';

/**
 * The workspace's planning model as a run uses it: the model that plans
 * described work, its connection and that connection's opened key.
 */
export type Planner = {
	connection_id: string;
	model_id: string;
	adapter: string;
	base_url: string | null;
	key: string;
};

/**
 * The planning model for a run that creates work from a description,
 * when the workspace set one other than the run's own. Undefined
 * otherwise, and when the set model cannot be used now (not offered,
 * not allowed, or its connection has no key): the run's model then
 * plans, as it does without the setting, and the run's log says why.
 */
export async function load_planner(
	scope: RunScope,
	run: Pick<
		RunForExecution,
		'generate' | 'model_id' | 'planning_model_id'
	>,
): Promise<Planner | undefined> {
	const { db, workspace_id, run_id } = scope;

	if (!run.generate) return undefined;

	const model_id =
		run.planning_model_id ??
		(await get_planning_model(db, workspace_id));

	if (!model_id || model_id === run.model_id) return undefined;

	try {
		const connection_id = await factory_model_connection(
			db,
			workspace_id,
			model_id,
		);

		const connection = await get_model_connection(
			db,
			workspace_id,
			connection_id,
		);

		if (!connection?.secret_id || !connection.sealed)
			throw new Error('Its connection has no key.');

		return {
			connection_id,
			model_id,
			adapter: connection.adapter,
			base_url: connection.base_url,
			// Opened only here, for this run; never stored or logged.
			key: open_secret(
				scope.master_key,
				connection.sealed,
				secret_context(workspace_id, connection.secret_id),
			),
		};
	} catch (cause) {
		log(
			run_id,
			`planning model ${model_id} not used: ${cause instanceof Error ? cause.message : String(cause)}`,
		);

		return undefined;
	}
}

/** The planning model as a conversation is told to use it. */
export function planner_ref(
	planner: Pick<Planner, 'adapter' | 'model_id'> | undefined,
): ModelRef | undefined {
	return planner
		? { provider: planner.adapter, modelId: planner.model_id }
		: undefined;
}
