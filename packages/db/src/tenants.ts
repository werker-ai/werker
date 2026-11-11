import type { Db } from './client.ts';

/**
 * Resolves a tenant by name for operator scripts, through a
 * security-definer function, so callers need no owner role.
 */
export async function tenant_id_by_name(db: Db, name: string) {
	const { rows } = await db.query<{ id: string | null }>(
		'SELECT tenant_id_by_name($1) AS id',
		[name],
	);

	return rows[0]?.id ?? null;
}
