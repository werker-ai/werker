import type {
	InstanceSettings,
	InstanceSettingsView,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';

export type { InstanceSettings } from '@werkerai/domain';

/** The instance's operator-set settings. */
export async function read_instance_settings(db: Db) {
	const { rows } = await db.query<InstanceSettingsView>(
		`SELECT worker_concurrency, default_workspace_run_limit, sandbox_host,
		        sandbox_adapter, sandbox_key IS NOT NULL AS sandbox_key_set,
		        sandbox_image, sandbox_memory_mb, sandbox_cpus,
		        sandbox_pids_limit, sandbox_max_running, sandbox_stop_waiting,
		        sandbox_network, sandbox_allowed_hosts,
		        attachment_count, attachment_file_mb,
		        json_build_object(
		          'host', sandbox_host_checked,
		          'cpus', sandbox_host_cpus,
		          'memory_mb', sandbox_host_memory_mb,
		          'checked_at', sandbox_host_checked_at,
		          'error', sandbox_host_error
		        ) AS host_check
		 FROM instance_settings`,
	);

	if (!rows[0]) throw new Error('instance_settings has no row');

	return rows[0];
}

/** How many files a request may carry, and the largest in MB. */
export async function read_attachment_limits(db: Db) {
	const { rows } = await db.query<{ count: number; file_mb: number }>(
		`SELECT attachment_count AS count, attachment_file_mb AS file_mb
		 FROM instance_settings`,
	);

	if (!rows[0]) throw new Error('instance_settings has no row');

	return rows[0];
}

/**
 * Changes instance settings (the web app checks the user is an
 * instance admin first). Keys left out keep their value.
 */
export async function update_instance_settings(
	db: Db,
	change: Partial<InstanceSettings> & {
		/** The sealed sandbox provider key; null removes it. */
		sandbox_key?: string | null;
	},
) {
	await db.query('SELECT update_instance_settings($1)', [change]);
}

/**
 * The sandbox provider's API key as stored: sealed, so only a holder
 * of the master key (a worker) can open it. Null when none is stored.
 */
export async function read_sandbox_key(db: Db) {
	const { rows } = await db.query<{ sandbox_key: string | null }>(
		'SELECT sandbox_key FROM instance_settings',
	);

	return rows[0]?.sandbox_key ?? null;
}

/** Records what a worker found when it checked the sandbox host. */
export async function record_sandbox_host_check(
	db: Db,
	check: {
		host: string;
		cpus: number | null;
		memory_mb: number | null;
		error: string | null;
	},
) {
	await db.query('SELECT record_sandbox_host_check($1, $2, $3, $4)', [
		check.host,
		check.cpus,
		check.memory_mb,
		check.error?.slice(0, 500) ?? null,
	]);
}
