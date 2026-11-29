import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';

const directory = new URL('../sql/', import.meta.url);

/** The migration files in `sql/`, in the order they are applied. */
export function migration_files() {
	return readdirSync(directory)
		.filter((name) => name.endsWith('.sql'))
		.sort();
}

/**
 * Applies each migration in `sql/` that the database has not had, in
 * name order, each in its own transaction, and records it in
 * `schema_migrations`. Returns the names it applied.
 */
export async function apply_migrations(owner_url: string) {
	const pool = new pg.Pool({ connectionString: owner_url });
	const applied_now: string[] = [];

	try {
		await pool.query(
			`CREATE TABLE IF NOT EXISTS schema_migrations (
				name text PRIMARY KEY,
				applied_at timestamptz NOT NULL DEFAULT now()
			)`,
		);

		const { rows } = await pool.query<{ name: string }>(
			'SELECT name FROM schema_migrations',
		);

		const applied = new Set(rows.map((row) => row.name));

		for (const name of migration_files()) {
			if (applied.has(name)) continue;
			await apply_one(pool, name);
			applied_now.push(name);
		}
	} finally {
		await pool.end();
	}

	return applied_now;
}

async function apply_one(pool: pg.Pool, name: string) {
	const client = await pool.connect();

	try {
		await client.query('BEGIN');
		await client.query(
			readFileSync(new URL(name, directory), 'utf8'),
		);
		await client.query(
			'INSERT INTO schema_migrations (name) VALUES ($1)',
			[name],
		);
		await client.query('COMMIT');
	} catch (cause) {
		await client.query('ROLLBACK');
		throw cause;
	} finally {
		client.release();
	}
}
