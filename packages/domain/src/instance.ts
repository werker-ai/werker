/** The sandbox adapters an instance can run its sandboxes with. */
export const sandbox_adapter_names = [
	'docker-gvisor',
	'daytona',
] as const;

/** Where Daytona sandboxes run: its one API address. */
export const daytona_api_url = 'https://app.daytona.io/api';

export type SandboxAdapterName =
	(typeof sandbox_adapter_names)[number];

/**
 * What the whole instance shares, set by an instance admin: how many
 * runs go at once, and every run's sandbox.
 */
export type InstanceSettings = {
	/** Runs one worker executes at once. */
	worker_concurrency: number;
	/** Running-runs cap per tenant; null for none. */
	default_tenant_run_limit: number | null;
	/** What runs the sandboxes: a Docker host with gVisor, or Daytona. */
	sandbox_adapter: SandboxAdapterName;
	/**
	 * Where they run; null: no sandboxes. A Docker host such as
	 * ssh://user@box, or Daytona's API URL.
	 */
	sandbox_host: string | null;
	sandbox_image: string;
	/** Per sandbox; null for no limit. */
	sandbox_memory_mb: number | null;
	sandbox_cpus: number | null;
	sandbox_pids_limit: number | null;
	/** Most sandboxes at once on the host; null for no limit. */
	sandbox_max_running: number | null;
	/** Stop a waiting run's sandbox (its files stay) until it resumes. */
	sandbox_stop_waiting: boolean;
	/** `none`: no network. `gateway`: only to the allowed hosts. */
	sandbox_network: 'none' | 'gateway';
	sandbox_allowed_hosts: string[];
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
