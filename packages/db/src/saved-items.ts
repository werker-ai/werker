import type { Db } from './client/client.ts';

/** A saved workflow or agent that can be run as it is. */
export type SavedItem = {
	kind: 'workflow' | 'agent';
	id: string;
	name: string;
	/** What it does: a workflow's description, an agent's task. */
	does: string;
};

/**
 * The workspace's saved work that runs as it is, newest change first, at
 * most `limit`: workflows with steps, and agents with a task that are
 * not a factory's members. `created_before` keeps only those saved
 * before then, for a check labelled against the work saved at a time.
 */
export function list_saved_items(
	db: Db,
	workspace_id: string,
	limit: number,
	created_before: string | null = null,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<SavedItem>(
			`SELECT kind, id, name, does FROM (
			   SELECT 'workflow' AS kind, w.id, w.name,
			          w.description AS does, w.updated_at, w.created_at
			   FROM workflows w
			   WHERE w.archived_at IS NULL AND EXISTS (SELECT 1 FROM workflow_steps s WHERE s.workflow_id = w.id)
			     AND btrim(w.description) <> ''
			   UNION ALL
			   SELECT 'agent', a.id, a.name, a.task, a.updated_at, a.created_at
			   FROM agents a
			   WHERE a.archived_at IS NULL AND btrim(coalesce(a.task, '')) <> ''
			     AND NOT EXISTS (
			       SELECT 1 FROM factory_members m WHERE m.agent_id = a.id)
			 ) saved
			 WHERE $2::timestamptz IS NULL OR created_at < $2::timestamptz
			 ORDER BY updated_at DESC LIMIT $1`,
			[limit, created_before],
		);

		return rows;
	});
}
