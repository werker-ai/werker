import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { local_owner_url } from '../client.ts';

const directory = new URL('../../sql/', import.meta.url);

const pool = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
});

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

for (const name of readdirSync(directory).sort()) {
	if (!name.endsWith('.sql') || applied.has(name)) continue;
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
		console.log(`applied ${name}`);
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
}

await pool.end();
