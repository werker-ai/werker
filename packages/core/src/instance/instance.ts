import {
	sandbox_key_context,
	seal_secret_for_master_key,
} from '@werkerai/connections';
import {
	update_instance_settings as db_update_instance_settings,
	read_instance_settings,
	type Db,
} from '@werkerai/db';
import {
	attachment_count_limit,
	attachment_file_mb_limit,
	sandbox_adapter_names,
	sandbox_api_urls,
	type InstanceSettings,
} from '@werkerai/domain';

/** Docker hosts a worker can reach: over SSH, TCP or a local socket. */
const host_pattern = /^(ssh|tcp|unix):\/\/\S+$/;

/** A site the gateway can allow: a host name, `.example.com` for subdomains. */
const allowed_host_pattern = /^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/**
 * The change, after checking its attachment limits: throws a
 * TypeError for one out of its range.
 */
function with_attachment_limits(change: Partial<InstanceSettings>) {
	for (const [key, limit] of [
		['attachment_count', attachment_count_limit],
		['attachment_file_mb', attachment_file_mb_limit],
	] as const) {
		const value = change[key];

		if (
			value !== undefined &&
			!(Number.isInteger(value) && value >= 1 && value <= limit.max)
		)
			throw new TypeError(
				`${key} must be a whole number from 1 to ${limit.max}.`,
			);
	}

	return change;
}

/**
 * Checks a change to the instance settings and returns it cleaned,
 * or throws a TypeError naming the first problem.
 */
export function check_instance_settings(
	change: Partial<InstanceSettings>,
): Partial<InstanceSettings> {
	const clean: Partial<InstanceSettings> = { ...change };

	for (const key of [
		'worker_concurrency',
		'default_workspace_run_limit',
		'sandbox_memory_mb',
		'sandbox_pids_limit',
		'sandbox_max_running',
	] as const) {
		if (!(key in change)) continue;
		const value = change[key];

		if (value === null) continue;

		if (value === undefined || !Number.isInteger(value) || value < 1)
			throw new TypeError(`${key} must be a whole number above 0.`);
	}

	if (change.worker_concurrency === null)
		throw new TypeError('worker_concurrency is required.');

	if (
		change.sandbox_cpus !== undefined &&
		change.sandbox_cpus !== null &&
		!(change.sandbox_cpus > 0)
	)
		throw new TypeError('sandbox_cpus must be above 0.');

	if (
		change.sandbox_adapter !== undefined &&
		!sandbox_adapter_names.includes(change.sandbox_adapter)
	)
		throw new TypeError('Unknown sandbox adapter.');

	if (change.sandbox_host !== undefined) {
		const host = change.sandbox_host?.trim() || null;

		// A hosted provider runs at one address; a Docker host is the
		// operator's.
		const api_url = change.sandbox_adapter
			? sandbox_api_urls[change.sandbox_adapter]
			: null;

		if (api_url) {
			if (host && host !== api_url)
				throw new TypeError(
					`${change.sandbox_adapter === 'daytona' ? 'Daytona' : 'Docker cloud'} sandboxes run at ${api_url}.`,
				);
		} else if (host && !host_pattern.test(host)) {
			throw new TypeError(
				'The sandbox host must look like ssh://user@host, tcp://host:port or unix:///path.',
			);
		}

		clean.sandbox_host = host;
	}

	if (
		change.sandbox_network === 'open' &&
		!(
			change.sandbox_adapter &&
			sandbox_api_urls[change.sandbox_adapter]
		)
	)
		throw new TypeError(
			'An open network is for hosted sandboxes only: on your own Docker host a sandbox could reach that host’s network.',
		);

	if (change.sandbox_image !== undefined) {
		const image = change.sandbox_image.trim();

		if (!image) throw new TypeError('An image is required.');
		clean.sandbox_image = image;
	}

	if (change.sandbox_allowed_hosts) {
		const hosts = [
			...new Set(
				change.sandbox_allowed_hosts
					.map((host) => host.trim().toLowerCase())
					.filter(Boolean),
			),
		];

		const wrong = hosts.find(
			(host) => !allowed_host_pattern.test(host),
		);

		if (wrong)
			throw new TypeError(
				`${wrong} is not a host name (such as api.example.com, or .example.com for its subdomains).`,
			);
		clean.sandbox_allowed_hosts = hosts;
	}

	return with_attachment_limits(clean);
}

/** The instance's settings and its sandbox host's last check. */
export function get_instance_settings(db: Db) {
	return read_instance_settings(db);
}

/**
 * Changes the instance settings. The caller has checked that the user
 * is an instance admin. Throws a TypeError for a bad value.
 */
export function update_instance_settings(
	db: Db,
	change: Partial<InstanceSettings>,
) {
	return db_update_instance_settings(
		db,
		check_instance_settings(change),
	);
}

/**
 * Stores the sandbox provider's API key (Daytona's key, or for Docker
 * cloud `<Docker ID>:<access token>`), sealed so that only
 * a worker can open it; null or an empty key removes it. The caller
 * has checked that the user is an instance admin.
 */
export function set_sandbox_key(
	db: Db,
	key: string | null,
	seal_key: Buffer,
) {
	const trimmed = key?.trim();

	return db_update_instance_settings(db, {
		sandbox_key: trimmed
			? seal_secret_for_master_key(
					seal_key,
					trimmed,
					sandbox_key_context(),
				)
			: null,
	});
}
