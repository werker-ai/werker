import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { test } from 'vitest';
import { create_db } from './client/client.ts';

/**
 * Helpers for the `*.postgres.test.ts` files. `pnpm test:postgres`
 * starts a throwaway server, migrates a template database and sets
 * WERKER_PG_TEST_URL; without it these tests skip.
 */
const server_url = process.env.WERKER_PG_TEST_URL;

/** The template every test database is copied from. */
export const template_database = 'werker_template';

/** `test`, or `test.skip` when no test server was started. */
export const pg_test = server_url ? test : test.skip;

function on_database(url: string, database: string, role?: string) {
	const parsed = new URL(url);

	parsed.pathname = `/${database}`;

	if (role) {
		parsed.username = role;
		parsed.password = role;
	}

	return parsed.href;
}

/**
 * A fresh, migrated database of its own: `owner` runs as the table
 * owner (no row-level security), `db` as the app role. `drop` closes
 * both and removes the database.
 */
export async function test_database() {
	if (!server_url) throw new Error('WERKER_PG_TEST_URL is not set.');

	const name = `test_${randomUUID().replaceAll('-', '')}`;

	const server = new pg.Client({
		connectionString: on_database(server_url, 'postgres'),
	});

	await server.connect();

	try {
		await server.query(
			`CREATE DATABASE "${name}" TEMPLATE "${template_database}"`,
		);
	} finally {
		await server.end();
	}

	const owner_url = on_database(server_url, name);
	const app_url = on_database(server_url, name, 'werker_app');
	const owner = new pg.Pool({ connectionString: owner_url });
	const db = create_db(app_url);

	const drop = async () => {
		await db.close();
		await owner.end();

		const cleanup = new pg.Client({
			connectionString: on_database(server_url, 'postgres'),
		});

		await cleanup.connect();
		await cleanup.query(`DROP DATABASE "${name}" WITH (FORCE)`);
		await cleanup.end();
	};

	return { name, owner, owner_url, app_url, db, drop };
}
