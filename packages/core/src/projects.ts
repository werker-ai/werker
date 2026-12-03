import {
	list_project_files,
	pack_project,
	read_project_file,
} from '@werkerai/connections';
import {
	delete_project as db_delete_project,
	get_project as db_get_project,
	list_projects as db_list_projects,
	list_project_saves,
	type Db,
} from '@werkerai/db';
import type {
	Project,
	ProjectFile,
	ProjectSave,
} from '@werkerai/domain';

/** The largest file of a project the web app shows in place. */
export const max_project_preview_bytes = 2 * 1024 * 1024;

/** A workspace's projects, the most recently saved first. */
export function list_projects(
	db: Db,
	workspace_id: string,
): Promise<Project[]> {
	return db_list_projects(db, workspace_id);
}

export type ProjectDetail = {
	project: Project;
	/** Its saved versions, the newest first. */
	saves: ProjectSave[];
	/** The files of the version asked for, by path. */
	files: ProjectFile[];
	/** The version `files` is of; null while nothing is saved. */
	version: string | null;
};

/**
 * The version of a project the workspace may read: one of its saved
 * versions, or its newest when none is named. Null for anything else,
 * so a version of another project is never read.
 */
function readable_version(
	project: Project,
	saves: readonly ProjectSave[],
	version?: string,
) {
	if (!version) return project.head;

	return saves.some((save) => save.commit_id === version)
		? version
		: null;
}

/**
 * The version of a workspace's project that `version` names, or its
 * newest when none is named. Null when the workspace has no such
 * project, it has no such version, or nothing is saved yet.
 */
export async function project_version(
	db: Db,
	workspace_id: string,
	project_id: string,
	version?: string,
): Promise<string | null> {
	const project = await db_get_project(db, workspace_id, project_id);

	if (!project) return null;

	return readable_version(
		project,
		await list_project_saves(db, workspace_id, project_id),
		version,
	);
}

/**
 * A project with its versions and the files of one of them (the
 * newest unless `version` names another). `dir` is where projects are
 * kept on disk. Undefined when the workspace has no such project.
 */
export async function get_project(
	db: Db,
	dir: string,
	workspace_id: string,
	project_id: string,
	version?: string,
): Promise<ProjectDetail | undefined> {
	const project = await db_get_project(db, workspace_id, project_id);

	if (!project) return undefined;

	const saves = await list_project_saves(
		db,
		workspace_id,
		project_id,
	);

	const shown = readable_version(project, saves, version);

	return {
		project,
		saves,
		version: shown,
		files: shown
			? await list_project_files(
					{ dir, workspace_id, project_id },
					shown,
				)
			: [],
	};
}

/**
 * One file of a project's version. Null when there is no such file or
 * it is larger than `max_bytes` (by default, too large to show in
 * place).
 */
export async function get_project_file(
	db: Db,
	dir: string,
	workspace_id: string,
	input: {
		project_id: string;
		path: string;
		version?: string;
		/** The largest file to return; the preview size unless given. */
		max_bytes?: number;
	},
): Promise<Buffer | null> {
	const project = await db_get_project(
		db,
		workspace_id,
		input.project_id,
	);

	if (!project) return null;

	const shown = readable_version(
		project,
		await list_project_saves(db, workspace_id, input.project_id),
		input.version,
	);

	if (!shown) return null;

	return read_project_file(
		{ dir, workspace_id, project_id: input.project_id },
		shown,
		input.path,
		input.max_bytes ?? max_project_preview_bytes,
	);
}

/** A project's version as a zip to download, with the project's name. */
export async function get_project_zip(
	db: Db,
	dir: string,
	workspace_id: string,
	project_id: string,
	version?: string,
): Promise<{ name: string; content: Buffer } | null> {
	const project = await db_get_project(db, workspace_id, project_id);

	if (!project) return null;

	const shown = readable_version(
		project,
		await list_project_saves(db, workspace_id, project_id),
		version,
	);

	if (!shown) return null;

	return {
		name: project.name,
		content: await pack_project(
			{ dir, workspace_id, project_id },
			shown,
			'zip',
		),
	};
}

/**
 * Deletes a project and queues its files for a worker to remove. Its
 * name, or undefined when the workspace has no such project. Refused
 * (a TypeError saying why) while a run works in it or a preview of it
 * is running.
 */
export function delete_project(
	db: Db,
	workspace_id: string,
	project_id: string,
): Promise<string | undefined> {
	return db_delete_project(db, workspace_id, project_id);
}
