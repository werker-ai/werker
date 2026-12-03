import type {
	PreviewPlan,
	PreviewStatus,
	ProjectPreview,
} from '@werkerai/domain';
import type { Db } from './client/client.ts';

/**
 * Channel notified with `workspace_id:project_id` when a preview is
 * asked for or changes: workers start and stop previews on it, and
 * the web app reads the preview again.
 */
export const project_previews_channel = 'project_previews';

export const live_previews = `('queued', 'sandbox', 'installing', 'starting', 'running')`;
const starting = `('sandbox', 'installing', 'starting')`;

const columns = `id, project_id, commit_id, status, plan, url, error, output,
	(stop_requested_at IS NOT NULL AND status IN ${live_previews}) AS stopping,
	created_at::text, expires_at::text`;

/**
 * Asks for a preview of a project's version, to be stopped
 * `lifetime_ms` from now unless it is running by then. A version has
 * one preview at a time: when one is waiting, starting or running,
 * that one is returned and nothing is started. `created` says which.
 */
export function request_project_preview(
	db: Db,
	workspace_id: string,
	input: {
		project_id: string;
		commit_id: string;
		lifetime_ms: number;
	},
): Promise<{ preview: ProjectPreview; created: boolean }> {
	return db.with_workspace(workspace_id, async (client) => {
		const made = await client.query<ProjectPreview>(
			`INSERT INTO project_previews
			   (workspace_id, project_id, commit_id, expires_at)
			 VALUES ($1, $2, $3, now() + $4 * interval '1 millisecond')
			 ON CONFLICT (project_id, commit_id) WHERE status IN ${live_previews}
			 DO NOTHING
			 RETURNING ${columns}`,
			[
				workspace_id,
				input.project_id,
				input.commit_id,
				input.lifetime_ms,
			],
		);

		if (made.rows[0]) return { preview: made.rows[0], created: true };

		const found = await client.query<ProjectPreview>(
			`SELECT ${columns} FROM project_previews
			 WHERE project_id = $1 AND commit_id = $2 AND status IN ${live_previews}`,
			[input.project_id, input.commit_id],
		);

		if (!found.rows[0])
			throw new Error('The preview ended as it was asked for again.');

		return { preview: found.rows[0], created: false };
	});
}

/**
 * The newest preview of a project's version, whatever became of it;
 * undefined when it was never previewed.
 */
export function latest_project_preview(
	db: Db,
	workspace_id: string,
	project_id: string,
	commit_id: string,
): Promise<ProjectPreview | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ProjectPreview>(
			`SELECT ${columns} FROM project_previews
			 WHERE project_id = $1 AND commit_id = $2
			 ORDER BY created_at DESC, id LIMIT 1`,
			[project_id, commit_id],
		);

		return rows[0];
	});
}

/**
 * Asks workers to stop a preview and delete its sandbox. Gives the
 * preview's project and version, or undefined when the workspace has no
 * such preview or it has already ended.
 */
export function request_project_preview_stop(
	db: Db,
	workspace_id: string,
	preview_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			project_id: string;
			commit_id: string;
		}>(
			`UPDATE project_previews
			 SET stop_requested_at = coalesce(stop_requested_at, now())
			 WHERE id = $1 AND status IN ${live_previews}
			 RETURNING project_id, commit_id`,
			[preview_id],
		);

		return rows[0];
	});
}

/** A preview a worker took to start. */
export type ClaimedPreview = {
	id: string;
	workspace_id: string;
	project_id: string;
	commit_id: string;
};

/**
 * Takes the oldest preview waiting for a worker, so no other worker
 * starts it. Null when none is waiting.
 */
export async function claim_project_preview(
	db: Db,
): Promise<ClaimedPreview | null> {
	const { rows } = await db.query<{
		preview_id: string;
		preview_workspace_id: string;
		preview_project_id: string;
		preview_commit_id: string;
	}>('SELECT * FROM claim_project_preview()');

	const row = rows[0];

	return row
		? {
				id: row.preview_id,
				workspace_id: row.preview_workspace_id,
				project_id: row.preview_project_id,
				commit_id: row.preview_commit_id,
			}
		: null;
}

/**
 * Records how far a worker has got with starting a preview, and that
 * it is still at it. False when the preview is no longer being
 * started (it was stopped, ran out of time or was taken as lost): the
 * worker then gives up on it.
 */
export function report_project_preview(
	db: Db,
	workspace_id: string,
	preview_id: string,
	progress: {
		status?: 'installing' | 'starting';
		plan?: PreviewPlan;
		sandbox?: string;
	} = {},
): Promise<boolean> {
	return db.with_workspace(workspace_id, async (client) => {
		const changed = await client.query(
			`UPDATE project_previews
			 SET status = coalesce($2, status),
			     plan = coalesce($3::jsonb, plan),
			     sandbox = coalesce($4, sandbox),
			     reported_at = now()
			 WHERE id = $1 AND status IN ${starting}
			   AND stop_requested_at IS NULL`,
			[
				preview_id,
				progress.status ?? null,
				progress.plan ? JSON.stringify(progress.plan) : null,
				progress.sandbox ?? null,
			],
		);

		return changed.rowCount === 1;
	});
}

/**
 * Records that a preview is running at `url`, to be stopped
 * `lifetime_ms` from now. False when it is no longer being started.
 */
export function record_project_preview_running(
	db: Db,
	workspace_id: string,
	preview_id: string,
	running: { url: string; lifetime_ms: number },
): Promise<boolean> {
	return db.with_workspace(workspace_id, async (client) => {
		const changed = await client.query(
			`UPDATE project_previews
			 SET status = 'running', url = $2, reported_at = now(),
			     expires_at = now() + $3 * interval '1 millisecond'
			 WHERE id = $1 AND status IN ${starting}
			   AND stop_requested_at IS NULL`,
			[preview_id, running.url, running.lifetime_ms],
		);

		return changed.rowCount === 1;
	});
}

/**
 * Records how a preview ended. Only a preview that has not ended yet
 * is changed; false when it already had.
 */
export function end_project_preview(
	db: Db,
	workspace_id: string,
	preview_id: string,
	end: {
		status: Extract<PreviewStatus, 'stopped' | 'expired' | 'failed'>;
		error?: string | null;
		output?: string | null;
	},
): Promise<boolean> {
	return db.with_workspace(workspace_id, async (client) => {
		const changed = await client.query(
			`UPDATE project_previews
			 SET status = $2, error = $3, output = $4, ended_at = now()
			 WHERE id = $1 AND status IN ${live_previews}`,
			[
				preview_id,
				end.status,
				end.error?.slice(0, 1000) ?? null,
				end.output?.slice(-8000) ?? null,
			],
		);

		return changed.rowCount === 1;
	});
}

/** A live preview of any workspace, as workers read it to end it. */
export type LivePreviewRow = {
	id: string;
	workspace_id: string;
	project_id: string;
	status: PreviewStatus;
	/** Its sandbox's name at the provider; null before it has one. */
	sandbox: string | null;
	stop_requested_at: string | null;
	expires_at: string;
	reported_at: string;
};

/** Every workspace's previews that have, or are getting, a sandbox. */
export async function list_live_project_previews(
	db: Db,
): Promise<LivePreviewRow[]> {
	const { rows } = await db.query<LivePreviewRow>(
		`SELECT preview_id AS id, preview_workspace_id AS workspace_id,
		        preview_project_id AS project_id, preview_status AS status,
		        preview_sandbox AS sandbox, stop_requested_at::text, expires_at::text, reported_at::text
		 FROM live_project_previews()`,
	);

	return rows;
}

/**
 * What a sandbox labelled with `id` is to the workspace's previews:
 * `live` while its preview has or is getting a sandbox, `ended` once
 * it has ended, undefined when `id` is no preview of the workspace's.
 */
export function project_preview_state(
	db: Db,
	workspace_id: string,
	id: string,
): Promise<
	{ state: 'live' | 'ended'; project_id: string } | undefined
> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			live: boolean;
			project_id: string;
		}>(
			`SELECT status IN ${live_previews} AS live, project_id
			 FROM project_previews WHERE id = $1`,
			[id],
		);

		const row = rows[0];

		return row
			? {
					state: row.live ? 'live' : 'ended',
					project_id: row.project_id,
				}
			: undefined;
	});
}

/** The run that saved a version of a project; null when none is recorded. */
export function project_version_run(
	db: Db,
	workspace_id: string,
	project_id: string,
	commit_id: string,
): Promise<string | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ run_id: string | null }>(
			`SELECT run_id FROM project_saves
			 WHERE project_id = $1 AND commit_id = $2
			 ORDER BY created_at DESC LIMIT 1`,
			[project_id, commit_id],
		);

		return rows[0]?.run_id ?? null;
	});
}
