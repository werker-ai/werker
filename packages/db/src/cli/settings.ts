import { parseArgs } from 'node:util';
import pg from 'pg';
import { local_owner_url } from '../client.ts';

// Operator action: shows or changes the instance settings. Workers
// re-read them whenever they look for work, so no restart is needed.
const { values } = parseArgs({
	options: {
		'worker-concurrency': { type: 'string' },
		'default-tenant-run-limit': { type: 'string' },
		'clear-default-tenant-run-limit': {
			type: 'boolean',
			default: false,
		},
	},
});

const whole_number = (flag: string, raw: string) => {
	const value = Number(raw);
	if (!Number.isInteger(value) || value < 1) {
		throw new Error(`--${flag} must be a whole number above 0`);
	}
	return value;
};

const pool = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
});
try {
	if (values['worker-concurrency']) {
		await pool.query(
			'UPDATE instance_settings SET worker_concurrency = $1',
			[
				whole_number(
					'worker-concurrency',
					values['worker-concurrency'],
				),
			],
		);
	}
	if (values['default-tenant-run-limit']) {
		await pool.query(
			'UPDATE instance_settings SET default_tenant_run_limit = $1',
			[
				whole_number(
					'default-tenant-run-limit',
					values['default-tenant-run-limit'],
				),
			],
		);
	}
	if (values['clear-default-tenant-run-limit']) {
		await pool.query(
			'UPDATE instance_settings SET default_tenant_run_limit = NULL',
		);
	}
	const { rows } = await pool.query<{
		worker_concurrency: number;
		default_tenant_run_limit: number | null;
	}>(
		'SELECT worker_concurrency, default_tenant_run_limit FROM instance_settings',
	);
	const settings = rows[0]!;
	console.log(`worker_concurrency: ${settings.worker_concurrency}`);
	console.log(
		`default_tenant_run_limit: ${settings.default_tenant_run_limit ?? 'none'}`,
	);
} finally {
	await pool.end();
}
