import type { Db } from './client/client.ts';
import { live_previews } from './project-previews.ts';
import { run_owner } from './projects.ts';
import { active_statuses as active } from './statuses.ts';

/**
 * Channel notified with `workspace_id:project_id` when a project's
 * folder is queued for removal: workers remove it on this.
 */
export const project_removals_channel = 'project_removals';

/**
 * Deletes a project, and queues its folder for a worker to remove (the
 * web app cannot write to it), in one transaction. Previews, saves and
 * step files go with the project (`ON DELETE CASCADE`); runs stay, with
 * `runs.project_id` set null. Refused (a TypeError saying why) while a
 * run that works in the project is queued, running or waiting, or a
 * preview of it has or is getting a sandbox. Returns the project's
 * name; undefined when the workspace has no such project.
 */
export function delete_project(
	db: Db,
	workspace_id: string,
	project_id: string,
): Promise<string | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		// A run saving into the project updates this row, so it waits.
		const project = await client.query<{
			name: string;
			owner_columns: Record<string, string | null>;
		}>(
			`SELECT name, jsonb_build_object('id', id, 'factory_id', factory_id,
			        'workflow_id', workflow_id, 'agent_id', agent_id,
			        'run_id', run_id) AS owner_columns
			 FROM projects WHERE id = $1 FOR UPDATE`,
			[project_id],
		);

		const found = project.rows[0];

		if (!found) return undefined;

		const runs = await client.query<{ id: string }>(
			`SELECT id FROM runs WHERE status IN ${active}`,
		);

		for (const { id } of runs.rows) {
			const owner = await run_owner(client, id);

			if (owner && found.owner_columns[owner.column] === owner.id)
				throw new TypeError(
					'A run is working in this project. Stop it or let it finish, then delete the project.',
				);
		}

		const previews = await client.query(
			`SELECT 1 FROM project_previews
			 WHERE project_id = $1 AND status IN ${live_previews}`,
			[project_id],
		);

		if (previews.rowCount)
			throw new TypeError(
				'A preview of this project is running. Stop it, then delete the project.',
			);

		await client.query('DELETE FROM projects WHERE id = $1', [
			project_id,
		]);
		await client.query(
			'INSERT INTO project_removals (project_id, workspace_id) VALUES ($1, $2)',
			[project_id, workspace_id],
		);

		return found.name;
	});
}

/** A project folder waiting for a worker to remove it. */
export type ProjectRemoval = {
	workspace_id: string;
	project_id: string;
};

/** Every workspace's folders waiting to be removed, oldest first. */
export async function list_project_removals(
	db: Db,
): Promise<ProjectRemoval[]> {
	const { rows } = await db.query<{
		removal_project_id: string;
		removal_workspace_id: string;
	}>('SELECT * FROM pending_project_removals()');

	return rows.map((row) => ({
		workspace_id: row.removal_workspace_id,
		project_id: row.removal_project_id,
	}));
}

/** Forgets a removal once its folder is gone. */
export async function finish_project_removal(
	db: Db,
	removal: ProjectRemoval,
) {
	await db.with_workspace(removal.workspace_id, (client) =>
		client.query(
			'DELETE FROM project_removals WHERE project_id = $1',
			[removal.project_id],
		),
	);
}
