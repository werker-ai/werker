import { parseArgs } from 'node:util';
import pg from 'pg';
import { local_owner_url } from '../client.ts';

// Operator action: shows or changes the instance settings. Workers
// re-read them whenever they look for work or start a run, so no
// restart is needed. A setting given as "none" is cleared (no limit).
const { values } = parseArgs({
	options: {
		'worker-concurrency': { type: 'string' },
		'default-tenant-run-limit': { type: 'string' },
		'sandbox-image': { type: 'string' },
		'sandbox-memory-mb': { type: 'string' },
		'sandbox-cpus': { type: 'string' },
		'sandbox-pids-limit': { type: 'string' },
		// none | gateway
		'sandbox-network': { type: 'string' },
		// Comma-separated; "none" for an empty allowlist.
		'sandbox-allowed-hosts': { type: 'string' },
	},
});

/** Flag, column, and whether it can be cleared and must be whole. */
const numeric = [
	['worker-concurrency', 'worker_concurrency', false, true],
	[
		'default-tenant-run-limit',
		'default_tenant_run_limit',
		true,
		true,
	],
	['sandbox-memory-mb', 'sandbox_memory_mb', true, true],
	['sandbox-cpus', 'sandbox_cpus', true, false],
	['sandbox-pids-limit', 'sandbox_pids_limit', true, true],
] as const;

const pool = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
});
try {
	for (const [flag, column, clearable, whole] of numeric) {
		const raw = values[flag];
		if (raw === undefined) continue;
		let value: number | null = null;
		if (raw === 'none') {
			if (!clearable) throw new Error(`--${flag} cannot be none`);
		} else {
			value = Number(raw);
			if (!(value > 0) || (whole && !Number.isInteger(value))) {
				throw new Error(
					`--${flag} must be ${whole ? 'a whole number' : 'a number'} above 0`,
				);
			}
		}
		await pool.query(`UPDATE instance_settings SET ${column} = $1`, [
			value,
		]);
	}
	if (values['sandbox-image']) {
		await pool.query(
			'UPDATE instance_settings SET sandbox_image = $1',
			[values['sandbox-image']],
		);
	}
	const network = values['sandbox-network'];
	if (network !== undefined) {
		if (network !== 'none' && network !== 'gateway') {
			throw new Error('--sandbox-network must be none or gateway');
		}
		await pool.query(
			'UPDATE instance_settings SET sandbox_network = $1',
			[network],
		);
	}
	const hosts = values['sandbox-allowed-hosts'];
	if (hosts !== undefined) {
		const list =
			hosts === 'none'
				? []
				: hosts
						.split(',')
						.map((host) => host.trim().toLowerCase())
						.filter(Boolean);
		await pool.query(
			'UPDATE instance_settings SET sandbox_allowed_hosts = $1',
			[list],
		);
	}
	const { rows } = await pool.query<
		Record<string, string | number | null>
	>(
		`SELECT worker_concurrency, default_tenant_run_limit, sandbox_image,
		        sandbox_memory_mb, sandbox_cpus, sandbox_pids_limit,
		        sandbox_network, sandbox_allowed_hosts
		 FROM instance_settings`,
	);
	for (const [key, value] of Object.entries(rows[0]!)) {
		const shown = Array.isArray(value)
			? value.join(',') || 'none'
			: value === null
				? 'none'
				: String(value);
		console.log(`${key}: ${shown}`);
	}
} finally {
	await pool.end();
}
