import { read_project_file } from '@werkerai/connections';
import {
	get_run as db_get_run,
	get_run_file as db_get_run_file,
	list_decisions as db_list_decisions,
	list_run_usage as db_list_run_usage,
	list_runs as db_list_runs,
	list_runs_page as db_list_runs_page,
	list_step_results as db_list_step_results,
	read_run_events as db_read_run_events,
	list_batch,
	load_run_plan,
	load_run_workflow,
	read_instance_settings,
	read_run_overview,
	read_usage_overview,
} from '@werkerai/db';
import {
	project_path,
	type ListQuery,
	type RunStatus,
} from '@werkerai/domain';
import type { Database } from '../database.ts';
import { is_id } from '../ids.ts';

export function list_runs(db: Database, workspace_id: string) {
	return db_list_runs(db, workspace_id);
}

export function list_decisions(db: Database, workspace_id: string) {
	return db_list_decisions(db, workspace_id);
}

export function get_run(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	return db_get_run(db, workspace_id, run_id);
}

export function read_run_events(
	db: Database,
	workspace_id: string,
	run_id: string,
	after: number,
) {
	return db_read_run_events(db, workspace_id, run_id, after);
}

/** A time zone Postgres and the browser both know, else UTC. */
export function known_time_zone(time_zone: string) {
	try {
		return new Intl.DateTimeFormat('en', {
			timeZone: time_zone,
		}).resolvedOptions().timeZone;
	} catch {
		return 'UTC';
	}
}

/**
 * The workspace's runs in numbers: per day in `time_zone`, the last 7
 * days, and saved workflows and agents by latest run.
 */
export function get_run_overview(
	db: Database,
	workspace_id: string,
	time_zone: string,
) {
	return read_run_overview(
		db,
		workspace_id,
		known_time_zone(time_zone),
	);
}

/** What a workspace's runs spent over the last 30 days, with days in `time_zone`. */
export function get_usage_overview(
	db: Database,
	workspace_id: string,
	time_zone: string,
) {
	return read_usage_overview(
		db,
		workspace_id,
		known_time_zone(time_zone),
	);
}

/** What one run spent, per model; empty before it has spent anything. */
export async function get_run_usage(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return [];

	return db_list_run_usage(db, workspace_id, run_id);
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

/** Every step report of a run, oldest first, with its files. */
export async function list_step_results(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return [];

	return db_list_step_results(db, workspace_id, run_id);
}

/** One page of the workspace's runs that are not archived. */
export function list_runs_page(
	db: Database,
	workspace_id: string,
	query: ListQuery,
) {
	return db_list_runs_page(db, workspace_id, query);
}

/** The largest file of a run the web app serves. */
const max_run_file_bytes = 50 * 1024 * 1024;

/**
 * One of a run's files with its content, read from the version of the
 * run's project that holds it (`dir` is where projects are kept).
 * Undefined if absent or too large to serve.
 */
export async function get_run_file(
	db: Database,
	dir: string,
	workspace_id: string,
	run_id: string,
	file_id: string,
) {
	if (!is_id(run_id) || !is_id(file_id)) return undefined;

	const file = await db_get_run_file(
		db,
		workspace_id,
		run_id,
		file_id,
	);

	if (!file) return undefined;

	const content = await read_project_file(
		{ dir, workspace_id, project_id: file.project_id },
		file.commit_id,
		project_path(file.path) ?? '',
		max_run_file_bytes,
	);

	return content ? { ...file, content } : undefined;
}

/**
 * What a generated run's plan asked of the platform (its schedule,
 * needs and unsupported parts) and the saved item it belongs to; null
 * when the run was not generated or has not been yet.
 */
export function get_run_plan(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	return load_run_plan(db, workspace_id, run_id);
}

/** A run's workflow steps (generated or given), or null. */
export function get_run_workflow(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	return load_run_workflow(db, workspace_id, run_id);
}

/** The jobs a run queued for its for_each step; empty for none. */
export function get_run_batch(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	return is_id(run_id)
		? list_batch(db, workspace_id, run_id)
		: Promise.resolve([]);
}

/** The instance's operator-set settings (read-only for the app). */
export function instance_settings(db: Database) {
	return read_instance_settings(db);
}
