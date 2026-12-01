import { get_run_file, type Database } from '@werkerai/core';

/**
 * Where this machine's worker keeps projects, which the web app reads
 * too: WERKER_PROJECTS_DIR, or data/projects in the repository.
 */
export const projects_dir =
	process.env.WERKER_PROJECTS_DIR ??
	new URL('../../../data/projects/', import.meta.url).pathname;

/** One of a run's files with its content, read from its project. */
export const read_kept_file = (
	db: Database,
	workspace_id: string,
	run_id: string,
	file_id: string,
) => get_run_file(db, projects_dir, workspace_id, run_id, file_id);
