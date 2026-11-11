import { parseArgs } from 'node:util';
import pg from 'pg';
import { local_owner_url } from '../client.ts';

// Operator action: caps how many runs a tenant may have running at
// once, across all workers. --clear removes the cap, so the instance's
// default_tenant_run_limit (Admin → Sandboxes) applies instead.
const { values } = parseArgs({
	options: {
		tenant: { type: 'string', default: 'tenant-a' },
		'max-running-runs': { type: 'string' },
		clear: { type: 'boolean', default: false },
	},
});

const pool = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
});

try {
	const { rows } = await pool.query<{ id: string }>(
		'SELECT id FROM auth.organization WHERE slug = $1',
		[values.tenant],
	);

	const tenant_id = rows[0]?.id;

	if (!tenant_id) throw new Error(`Unknown tenant ${values.tenant}`);

	if (values.clear) {
		await pool.query(
			'DELETE FROM tenant_limits WHERE tenant_id = $1',
			[tenant_id],
		);
		console.log(`${values.tenant}: no running-runs cap`);
	} else {
		const max = Number(values['max-running-runs']);

		if (!Number.isInteger(max) || max < 1) {
			throw new Error(
				'--max-running-runs must be a whole number above 0',
			);
		}

		await pool.query(
			`INSERT INTO tenant_limits (tenant_id, max_running_runs)
			 VALUES ($1, $2)
			 ON CONFLICT (tenant_id) DO UPDATE SET max_running_runs = $2`,
			[tenant_id, max],
		);
		console.log(`${values.tenant}: at most ${max} running runs`);
	}
} finally {
	await pool.end();
}
