import type { Db } from './client.ts';

export type RoleOverrideRow = {
	role: string;
	permission: string;
	allowed: boolean;
};

/** The tenant's changes to its roles' built-in permissions. */
export function list_role_overrides(
	db: Db,
	tenant_id: string,
): Promise<RoleOverrideRow[]> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RoleOverrideRow>(
			`SELECT role, permission, allowed
			 FROM role_permission_overrides
			 ORDER BY role, permission`,
		);

		return rows;
	});
}

/**
 * Sets whether a role holds a permission in this tenant; `null` goes
 * back to the role's built-in permission.
 */
export function set_role_override(
	db: Db,
	tenant_id: string,
	role: string,
	permission: string,
	allowed: boolean | null,
) {
	return db.with_tenant(tenant_id, async (client) => {
		if (allowed === null) {
			await client.query(
				`DELETE FROM role_permission_overrides
				 WHERE tenant_id = $1 AND role = $2 AND permission = $3`,
				[tenant_id, role, permission],
			);

			return;
		}

		await client.query(
			`INSERT INTO role_permission_overrides (tenant_id, role, permission, allowed)
			 VALUES ($1, $2, $3, $4)
			 ON CONFLICT (tenant_id, role, permission) DO UPDATE
			 SET allowed = EXCLUDED.allowed, updated_at = now()`,
			[tenant_id, role, permission, allowed],
		);
	});
}
