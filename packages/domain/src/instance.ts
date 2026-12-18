/** The sandbox adapters an instance can run its sandboxes with. */
export const sandbox_adapter_names = [
	'docker-gvisor',
	'daytona',
	'e2b',
	'docker-cloud',
] as const;

/** Where Daytona sandboxes run: its one API address. */
export const daytona_api_url = 'https://app.daytona.io/api';

/** Where Docker Cloud Sandboxes are managed: its one API address. */
export const docker_cloud_api_url =
	'https://connect.docker.com/sandboxes';

export type SandboxAdapterName =
	(typeof sandbox_adapter_names)[number];

/**
 * What a sandbox can reach. `none`: nothing. `gateway`: only the
 * allowed hosts. `open`: every site, as the hosted providers allow by
 * default; not offered on the operator's own Docker host, where an
 * open sandbox could reach that host's network.
 */
export const sandbox_networks = ['none', 'gateway', 'open'] as const;

export type SandboxNetwork = (typeof sandbox_networks)[number];

/**
 * The sizes Docker Cloud Sandboxes sells: it accepts no other pair of
 * CPUs and memory.
 */
export const docker_cloud_sizes = [
	{ name: 'Micro', cpus: 1, memory_mb: 2048 },
	{ name: 'Small', cpus: 2, memory_mb: 4096 },
	{ name: 'Medium', cpus: 4, memory_mb: 8192 },
	{ name: 'Large', cpus: 8, memory_mb: 16_384 },
	{ name: 'XL', cpus: 16, memory_mb: 32_768 },
] as const;

export type DockerCloudSize = (typeof docker_cloud_sizes)[number];

/**
 * The smallest Docker cloud size that covers the CPU and memory
 * limits: the smallest of all without limits, the largest when the
 * limits are above every size.
 */
export function docker_cloud_size(limits: {
	cpus: number | null;
	memory_mb: number | null;
}): DockerCloudSize {
	return (
		docker_cloud_sizes.find(
			(size) =>
				size.cpus >= (limits.cpus ?? 0) &&
				size.memory_mb >= (limits.memory_mb ?? 0),
		) ?? docker_cloud_sizes[4]
	);
}

/**
 * The one API address of each hosted sandbox provider; null for an
 * adapter that runs on the operator's own host.
 */
export const sandbox_api_urls: Readonly<
	Record<SandboxAdapterName, string | null>
> = {
	'docker-gvisor': null,
	daytona: daytona_api_url,
	e2b: 'https://api.e2b.app',
	'docker-cloud': docker_cloud_api_url,
};

/**
 * What the whole instance shares, set by an instance admin: how many
 * runs go at once, and every run's sandbox.
 */
export type InstanceSettings = {
	/** Runs one worker executes at once. */
	worker_concurrency: number;
	/** Running-runs cap per workspace; null for none. */
	default_workspace_run_limit: number | null;
	/**
	 * What runs the sandboxes: a Docker host with gVisor, Daytona or
	 * Docker Cloud Sandboxes.
	 */
	sandbox_adapter: SandboxAdapterName;
	/**
	 * Where they run; null: no sandboxes. A Docker host such as
	 * ssh://user@box, or a hosted provider's API URL.
	 */
	sandbox_host: string | null;
	/**
	 * The image a sandbox starts from unless the plan of its run picked
	 * another of the listed images. Always one of them.
	 */
	sandbox_image: string;
	/** Per sandbox; null for no limit. */
	sandbox_memory_mb: number | null;
	sandbox_cpus: number | null;
	sandbox_pids_limit: number | null;
	/** Most sandboxes at once on the host; null for no limit. */
	sandbox_max_running: number | null;
	/** Stop a waiting run's sandbox (its files stay) until it resumes. */
	sandbox_stop_waiting: boolean;
	sandbox_network: SandboxNetwork;
	sandbox_allowed_hosts: string[];
	/** Most files one request may carry (`attachment_count_limit`). */
	attachment_count: number;
	/** Largest attached file, in MB (`attachment_file_mb_limit`). */
	attachment_file_mb: number;
};

/** The saved settings as read back: never the sandbox key itself. */
export type InstanceSettingsView = InstanceSettings & {
	host_check: SandboxHostCheck;
	/** Whether a sandbox provider API key is stored. */
	sandbox_key_set: boolean;
};

/** The sandbox host's size, from the workers' last check of it. */
export type SandboxHostCheck = {
	/** The host that was checked; stale when the setting changed since. */
	host: string | null;
	cpus: number | null;
	memory_mb: number | null;
	checked_at: string | null;
	error: string | null;
};

/**
 * An image a sandbox can start from, as an instance admin listed it,
 * with what a worker found installed when it started one from it.
 */
export type SandboxImage = {
	/** The image reference, such as `python:3.13-slim`. */
	image: string;
	/** The one a run gets when its plan picks none. */
	is_default: boolean;
	/**
	 * What the last probe that worked found installed, in one line;
	 * null until one has.
	 */
	contents: string | null;
	/** When it was last probed; null when never. */
	probed_at: string | null;
	/** Why the last probe failed; null when it worked. */
	probe_error: string | null;
	/**
	 * A probe is due: it was never probed where sandboxes run now, or
	 * one was asked for.
	 */
	probing: boolean;
};
