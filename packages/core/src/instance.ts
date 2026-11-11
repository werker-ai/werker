import {
	read_instance_settings,
	update_instance_settings as db_update_instance_settings,
	type Db,
} from '@werkerai/db';
import type { InstanceSettings } from '@werkerai/domain';

/** Docker hosts a worker can reach: over SSH, TCP or a local socket. */
const host_pattern = /^(ssh|tcp|unix):\/\/\S+$/;

/** A site the gateway can allow: a host name, `.example.com` for subdomains. */
const allowed_host_pattern = /^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/**
 * Checks a change to the instance settings and returns it cleaned,
 * or throws a TypeError naming the first problem.
 */
export function check_instance_settings(
	change: Partial<InstanceSettings>,
): Partial<InstanceSettings> {
	const clean: Partial<InstanceSettings> = { ...change };

	const whole = (key: keyof InstanceSettings, value: unknown) => {
		if (value === null) return;

		if (!Number.isInteger(value) || (value as number) < 1)
			throw new TypeError(`${key} must be a whole number above 0.`);
	};

	for (const key of [
		'worker_concurrency',
		'default_tenant_run_limit',
		'sandbox_memory_mb',
		'sandbox_pids_limit',
		'sandbox_max_running',
	] as const) {
		if (key in change) whole(key, change[key]);
	}

	if (change.worker_concurrency === null)
		throw new TypeError('worker_concurrency is required.');

	if (
		change.sandbox_cpus !== undefined &&
		change.sandbox_cpus !== null &&
		!(change.sandbox_cpus > 0)
	)
		throw new TypeError('sandbox_cpus must be above 0.');

	if (change.sandbox_host !== undefined) {
		const host = change.sandbox_host?.trim() || null;

		if (host && !host_pattern.test(host))
			throw new TypeError(
				'The sandbox host must look like ssh://user@host, tcp://host:port or unix:///path.',
			);
		clean.sandbox_host = host;
	}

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

	return clean;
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
