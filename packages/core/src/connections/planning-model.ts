import {
	get_planning_model as db_get_planning_model,
	set_planning_model as db_set_planning_model,
	type Db,
} from '@werkerai/db';
import { run_model_connection } from './connections.ts';

/**
 * The model the workspace plans described work with: it decides between
 * an agent, a workflow and a team and writes it, and the model picked
 * for the work then only does the work. Null when none is set: the
 * picked model plans too.
 */
export function get_planning_model(db: Db, workspace_id: string) {
	return db_get_planning_model(db, workspace_id);
}

/**
 * Sets the planning model, or clears it with null. Refused unless a
 * run could use the model now: offered, available and allowed.
 */
export async function set_planning_model(
	db: Db,
	workspace_id: string,
	model_id: string | null,
) {
	const chosen = model_id?.trim() || null;

	if (chosen) await run_model_connection(db, workspace_id, chosen);

	await db_set_planning_model(db, workspace_id, chosen);

	return chosen;
}
