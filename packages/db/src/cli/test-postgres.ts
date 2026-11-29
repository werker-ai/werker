import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { apply_migrations } from '../migrations.ts';
import { start_scratch_postgres } from '../scratch-postgres.ts';
import { template_database } from '../testing.ts';

// `pnpm test:postgres`: runs every *.postgres.test.ts against a
// throwaway Postgres container. The migrations are applied once to a
// template database; each test copies it. Extra arguments go to vitest.
const server = start_scratch_postgres();

try {
	const maintenance = new pg.Client({
		connectionString: server.url('postgres'),
	});

	await maintenance.connect();
	await maintenance.query(`CREATE DATABASE "${template_database}"`);
	await maintenance.end();
	await apply_migrations(server.url(template_database));

	const result = spawnSync(
		'pnpm',
		[
			'exec',
			'vp',
			'test',
			'run',
			'--no-file-parallelism',
			'.postgres.test.ts',
			...process.argv.slice(2),
		],
		{
			cwd: new URL('../../../../', import.meta.url),
			stdio: 'inherit',
			env: {
				...process.env,
				WERKER_PG_TEST_URL: server.url('postgres'),
			},
		},
	);

	process.exitCode = result.status ?? 1;
} finally {
	server.stop();
}
