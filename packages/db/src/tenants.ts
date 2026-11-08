import type { Db } from './client.ts';

/**
 * Spike stand-in for sign-in: resolves a tenant by name through a
 * security-definer function, so callers need no owner role.
 */
export async function dev_tenant_id(db: Db, name: string) {
	const { rows } = await db.query<{ id: string | null }>(
		'SELECT dev_tenant_id($1) AS id',
		[name],
	);
	return rows[0]?.id ?? null;
}
