import type { Db } from '../client/client.ts';

export type RoleOverrideRow = {
	role: string;
	permission: string;
	allowed: boolean;
};

/** The workspace's changes to its roles' built-in permissions. */
export function list_role_overrides(
	db: Db,
	workspace_id: string,
): Promise<RoleOverrideRow[]> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RoleOverrideRow>(
			`SELECT role, permission, allowed
			 FROM role_permission_overrides
			 ORDER BY role, permission`,
		);

		return rows;
	});
}

/**
 * Sets whether a role holds a permission in this workspace; `null` goes
 * back to the role's built-in permission.
 */
export function set_role_override(
	db: Db,
	workspace_id: string,
	role: string,
	permission: string,
	allowed: boolean | null,
) {
	return db.with_workspace(workspace_id, async (client) => {
		if (allowed === null) {
			await client.query(
				`DELETE FROM role_permission_overrides
				 WHERE workspace_id = $1 AND role = $2 AND permission = $3`,
				[workspace_id, role, permission],
			);

			return;
		}

		await client.query(
			`INSERT INTO role_permission_overrides (workspace_id, role, permission, allowed)
			 VALUES ($1, $2, $3, $4)
			 ON CONFLICT (workspace_id, role, permission) DO UPDATE
			 SET allowed = EXCLUDED.allowed, updated_at = now()`,
			[workspace_id, role, permission, allowed],
		);
	});
}
