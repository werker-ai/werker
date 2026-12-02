import {
	changed_project_files,
	type ChangedFile,
} from '@werkerai/connections';
import {
	get_project as db_get_project,
	list_project_saves,
	read_factory_status,
	workspace_runs_channel,
	type Db,
} from '@werkerai/db';
import type { Project, ProjectSave } from '@werkerai/domain';
import { is_id } from '../ids.ts';
import { wakes } from '../feeds/wakes.ts';

const day_ms = 24 * 60 * 60 * 1000;

/**
 * The start of "today" a page asked for: its own midnight. Anything
 * missing, in the future or more than a day and a half back is the
 * last 24 hours instead.
 */
export function status_since(asked: string | null, now = Date.now()) {
	const time = asked ? Date.parse(asked) : Number.NaN;

	if (
		Number.isFinite(time) &&
		time <= now &&
		now - time <= 1.5 * day_ms
	)
		return new Date(time);

	return new Date(now - day_ms);
}

/**
 * Calls `wake` when a run of the workspace changes status or a message is
 * posted in any room, the two things a factory's status reads.
 */
function watch_factory(
	db: Db,
	workspace_id: string,
	wake: () => void,
) {
	return Promise.all([
		db.listen(workspace_runs_channel, (payload) => {
			if (payload === undefined || payload === workspace_id) wake();
		}),
		db.listen('factory_messages_changed', () => wake()),
		db.listen('factory_threads_changed', () => wake()),
	]).then((stops) => () => {
		for (const stop of stops) stop();
	});
}

/**
 * A factory's status (`read_factory_status`), read again whenever one
 * of the workspace's runs changes or a room gets a message, and sent when
 * it differs from the last. `since` is the start of the day its cost
 * is counted from.
 */
export async function* follow_factory_status(
	db: Db,
	workspace_id: string,
	factory_id: string,
	options: {
		since: Date;
		signal?: AbortSignal;
		fallback_ms?: number;
	},
) {
	if (!is_id(factory_id)) return;

	let last: string | undefined;

	const changes = wakes(
		(wake) => watch_factory(db, workspace_id, wake),
		options,
	);

	for await (const _ of changes) {
		const status = await read_factory_status(
			db,
			workspace_id,
			factory_id,
			options.since,
		);

		const snapshot = JSON.stringify(status);

		if (snapshot === last) continue;
		last = snapshot;
		yield status;
	}
}

/** A factory's project, as its page's project card shows it. */
export type FactoryProject = {
	project: Project;
	/** How many versions it has: the newest is "v" this. */
	versions: number;
	/** The newest version; null while nothing is saved. */
	latest: ProjectSave | null;
	/** What the newest version added, changed and removed. */
	changed: ChangedFile[];
};

/**
 * The project of the factory (`projects.factory_id`) with what its
 * newest version changed. Null when the factory has none. `dir` is
 * where projects are kept on disk.
 */
export async function get_factory_project(
	db: Db,
	dir: string,
	workspace_id: string,
	project_id: string,
): Promise<FactoryProject | null> {
	if (!is_id(project_id)) return null;

	const project = await db_get_project(db, workspace_id, project_id);

	if (!project) return null;

	const saves = await list_project_saves(
		db,
		workspace_id,
		project_id,
	);

	return {
		project,
		versions: saves.length,
		latest: saves[0] ?? null,
		changed: project.head
			? await changed_project_files(
					{ dir, workspace_id, project_id },
					project.head,
				)
			: [],
	};
}
