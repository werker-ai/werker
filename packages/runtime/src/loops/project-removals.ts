import { remove_project } from '@werkerai/connections';
import {
	finish_project_removal,
	list_project_removals,
	project_removals_channel,
	type Db,
} from '@werkerai/db';

/** Picks up removals whose notification was missed, or that failed. */
const poll_ms = 30_000;

const message_of = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/**
 * Removes the folder of every deleted project, oldest first, then
 * forgets the removal. A folder that cannot be removed keeps its
 * removal, which is tried again on the next round.
 */
export async function remove_due_projects(
	db: Db,
	projects_dir: string,
	remove = remove_project,
) {
	for (const removal of await list_project_removals(db)) {
		try {
			await remove({ dir: projects_dir, ...removal });
			await finish_project_removal(db, removal);
		} catch (cause) {
			console.error(
				`project ${removal.project_id.slice(0, 8)} could not be removed: ${message_of(cause)}`,
			);
		}
	}
}

/**
 * Removes the folders of deleted projects: woken by the queue's
 * notification, and by a slow poll. Several workers may race for one
 * folder; removing it twice is harmless. Returns how to stop.
 */
export async function start_project_removals(
	db: Db,
	projects_dir: string,
) {
	let removing = false;
	let again = false;

	const drain = async () => {
		again = true;

		if (removing) return;
		removing = true;

		try {
			while (again) {
				again = false;
				await remove_due_projects(db, projects_dir);
			}
		} catch (cause) {
			console.error(`removing projects failed: ${message_of(cause)}`);
		} finally {
			removing = false;
		}
	};

	const unlisten = await db.listen(
		project_removals_channel,
		() => void drain(),
	);

	const poll = setInterval(() => void drain(), poll_ms);
	void drain();

	return () => {
		unlisten();
		clearInterval(poll);
	};
}
