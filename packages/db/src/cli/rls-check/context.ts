import assert from 'node:assert/strict';
import type { Db, Queryable } from '../../client.ts';

export type Tenant = { id: string; name: string };

export type Connection = {
	id: string;
	tenant_id: string;
	secret_id: string | null;
};

/** What every check needs: the app-role database and two tenants. */
export type Checks = {
	app: Db;
	a: Tenant;
	b: Tenant;
	a_connection: Connection;
};

/** A check that runs in one open transaction as tenant a. */
export type Fixture = Checks & {
	client: Queryable;
	/** `app` with every tenant scope served by the one transaction. */
	db: Db;
};

export const rollback = new Error('rollback lifecycle fixtures');

export function use_tenant(client: Queryable, tenant_id: string) {
	return client.query(
		"SELECT set_config('app.tenant_id', $1, true)",
		[tenant_id],
	);
}

/** A Db whose tenant scopes all run in `client`, back to tenant a after. */
export function fixture_db(
	app: Db,
	client: Queryable,
	a_id: string,
): Db {
	return {
		...app,
		async with_tenant(tenant_id, fn) {
			await use_tenant(client, tenant_id);

			try {
				return await fn(client);
			} finally {
				await use_tenant(client, a_id);
			}
		},
	};
}

/**
 * Expects `sql` to fail. A savepoint keeps the expected PostgreSQL
 * error from aborting the fixture transaction.
 */
export async function refused(
	client: Queryable,
	sql: string,
	params: unknown[],
	pattern: RegExp,
) {
	await client.query('SAVEPOINT expected_failure');

	try {
		await assert.rejects(client.query(sql, params), pattern);
	} finally {
		await client.query('ROLLBACK TO SAVEPOINT expected_failure');
		await client.query('RELEASE SAVEPOINT expected_failure');
	}
}
