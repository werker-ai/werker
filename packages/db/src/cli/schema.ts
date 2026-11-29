import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { apply_migrations } from '../migrations.ts';
import { normalise_dump, snapshot_path } from '../schema-snapshot.ts';
import { start_scratch_postgres } from '../scratch-postgres.ts';

// `pnpm db:schema`: applies every migration in sql/ to an empty
// database on a throwaway Postgres container and writes the result to
// packages/db/schema.sql. With --check it writes nothing and fails when
// the file differs, which is how CI catches a forgotten update.
const check = process.argv.includes('--check');
const server = start_scratch_postgres();

try {
	const maintenance = new pg.Client({
		connectionString: server.url('postgres'),
	});

	await maintenance.connect();
	await maintenance.query('CREATE DATABASE werker');
	await maintenance.end();
	await apply_migrations(server.url('werker'));

	const dump = normalise_dump(
		server.exec([
			'pg_dump',
			'-h',
			'127.0.0.1',
			'-U',
			'werker',
			'-d',
			'werker',
			'--schema-only',
			'--no-owner',
			'--exclude-table=schema_migrations',
		]),
	);

	const path = fileURLToPath(snapshot_path);

	if (!check) {
		writeFileSync(path, dump);
		console.log(`wrote ${path}`);
	} else if (readFileSync(path, 'utf8') !== dump) {
		console.error(
			`${path} does not match the migrations in sql/. Run pnpm db:schema and commit the result.`,
		);
		process.exitCode = 1;
	} else {
		console.log(`${path} matches the migrations`);
	}
} finally {
	server.stop();
}
