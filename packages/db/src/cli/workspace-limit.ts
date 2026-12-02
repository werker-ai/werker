import { parseArgs } from 'node:util';
import pg from 'pg';
import { local_owner_url } from '../client/client.ts';

// Operator action: caps how many runs a workspace may have running at
// once, across all workers. --clear removes the cap, so the instance's
// default_workspace_run_limit (Admin → Sandboxes) applies instead.
const { values } = parseArgs({
	options: {
		workspace: { type: 'string', default: 'workspace-a' },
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
		[values.workspace],
	);

	const workspace_id = rows[0]?.id;

	if (!workspace_id)
		throw new Error(`Unknown workspace ${values.workspace}`);

	if (values.clear) {
		await pool.query(
			'DELETE FROM workspace_limits WHERE workspace_id = $1',
			[workspace_id],
		);
		console.log(`${values.workspace}: no running-runs cap`);
	} else {
		const max = Number(values['max-running-runs']);

		if (!Number.isInteger(max) || max < 1) {
			throw new Error(
				'--max-running-runs must be a whole number above 0',
			);
		}

		await pool.query(
			`INSERT INTO workspace_limits (workspace_id, max_running_runs)
			 VALUES ($1, $2)
			 ON CONFLICT (workspace_id) DO UPDATE SET max_running_runs = $2`,
			[workspace_id, max],
		);
		console.log(`${values.workspace}: at most ${max} running runs`);
	}
} finally {
	await pool.end();
}
