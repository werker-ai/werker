import {
	active_run_statuses,
	finished_run_statuses,
	outcome_run_statuses,
	working_run_statuses,
	type RunStatus,
} from '@werkerai/domain';

/** A group of run statuses as a SQL list for `IN`. */
const sql_list = (statuses: readonly RunStatus[]) =>
	`(${statuses.map((status) => `'${status}'`).join(', ')})`;

export const active_statuses = sql_list(active_run_statuses);
export const working_statuses = sql_list(working_run_statuses);
export const finished_statuses = sql_list(finished_run_statuses);
export const outcome_statuses = sql_list(outcome_run_statuses);
