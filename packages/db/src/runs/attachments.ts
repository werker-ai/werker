import type { Attachment } from '@werkerai/domain';
import type { Db, Queryable } from '../client/client.ts';

/** An attached file with its bytes, as a run is queued with it. */
export type AttachmentFile = Attachment & { content: Buffer };

/** Keeps a new run's attachments, in the transaction that inserts it. */
export async function insert_run_attachments(
	client: Queryable,
	workspace_id: string,
	run_id: string,
	files: readonly AttachmentFile[],
) {
	for (const [position, file] of files.entries())
		await client.query(
			`INSERT INTO run_attachments
			   (run_id, workspace_id, position, name, media_type, size, content)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			[
				run_id,
				workspace_id,
				position,
				file.name,
				file.media_type,
				file.content.length,
				file.content,
			],
		);
}

/** What was sent with a run, in order, without the bytes. */
export async function list_run_attachments(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<Attachment>(
			`SELECT name, media_type, size::float8 AS size
			 FROM run_attachments WHERE run_id = $1 ORDER BY position`,
			[run_id],
		);

		return rows;
	});
}

/**
 * The run's attachments that still hold their bytes, in order: none
 * once the run has finished.
 */
export async function read_run_attachments(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<AttachmentFile>(
			`SELECT name, media_type, size::float8 AS size, content
			 FROM run_attachments
			 WHERE run_id = $1 AND content IS NOT NULL ORDER BY position`,
			[run_id],
		);

		return rows;
	});
}

/** Keep the original bytes on finish unless this run published a project save. */
export async function clear_run_attachments(
	client: Queryable,
	run_id: string,
	{ require_save = false } = {},
) {
	await client.query(
		`UPDATE run_attachments SET content = NULL
		 WHERE run_id = $1 AND content IS NOT NULL
		   AND (NOT $2::boolean OR EXISTS (SELECT 1 FROM project_saves WHERE run_id = $1))`,
		[run_id, require_save],
	);
}
