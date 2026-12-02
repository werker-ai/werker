import type { Db } from '../client/client.ts';

/**
 * Resolves a workspace by name for operator scripts, through a
 * security-definer function, so callers need no owner role.
 */
export async function workspace_id_by_name(db: Db, name: string) {
	const { rows } = await db.query<{ id: string | null }>(
		'SELECT workspace_id_by_name($1) AS id',
		[name],
	);

	return rows[0]?.id ?? null;
}
