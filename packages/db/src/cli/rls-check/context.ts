import assert from 'node:assert/strict';
import type { Db, Queryable } from '../../client/client.ts';

export type Workspace = {
	id: string;
	name: string;
	/** One of its members, which the app role cannot look up. */
	member_id: string;
};

export type Connection = {
	id: string;
	workspace_id: string;
	secret_id: string | null;
};

/** What every check needs: the app-role database and two workspaces. */
export type Checks = {
	app: Db;
	a: Workspace;
	b: Workspace;
	a_connection: Connection;
};

/** A check that runs in one open transaction as workspace a. */
export type Fixture = Checks & {
	client: Queryable;
	/** `app` with every workspace scope served by the one transaction. */
	db: Db;
};

export const rollback = new Error('rollback lifecycle fixtures');

export function use_workspace(
	client: Queryable,
	workspace_id: string,
) {
	return client.query(
		"SELECT set_config('app.workspace_id', $1, true)",
		[workspace_id],
	);
}

/** A Db whose workspace scopes all run in `client`, back to workspace a after. */
export function fixture_db(
	app: Db,
	client: Queryable,
	a_id: string,
): Db {
	return {
		...app,
		async with_workspace(workspace_id, fn) {
			await use_workspace(client, workspace_id);

			try {
				return await fn(client);
			} finally {
				await use_workspace(client, a_id);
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
