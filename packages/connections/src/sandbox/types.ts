import type { SandboxNetwork } from '@werkerai/domain';

/** Operator-set image, limits and network for every sandbox. */
export type SandboxSettings = {
	image: string;
	memory_mb: number | null;
	cpus: number | null;
	pids_limit: number | null;
	/**
	 * `none`: no network. `gateway`: only the sandbox gateway, or a
	 * hosted provider's own allowlist. `open`: every site (hosted
	 * providers only; a Docker host treats it as `none`).
	 */
	network: SandboxNetwork;
	/** Hosts the gateway forwards to (`.example.com` for subdomains). */
	allowed_hosts: readonly string[];
};

export type ShellResult = {
	stdout: string;
	stderr: string;
	exit_code: number;
};

/** One run's keys, held by the gateway, never by the sandbox. */
export type SandboxGrant = {
	token: string;
	connections: Record<
		string,
		{
			origin: string;
			key: string;
			/** Git grants cannot be used through the general API proxy. */
			git?: {
				origin: string;
				repositories: readonly string[];
				expires_at: number;
			};
		}
	>;
};

/** One run's sandbox: created on first use, reused after a restart. */
export type Sandbox = {
	readonly name: string;
	/** Atomically replaces the gateway grant without creating an unused sandbox. */
	refresh_grant(grant: SandboxGrant): Promise<void>;
	/** Write bytes to a prepared temporary file. The transfer helper verifies and renames it. */
	upload?(path: string, content: Buffer): Promise<void>;
	shell(command: string, signal?: AbortSignal): Promise<ShellResult>;
	/**
	 * Reads a file under /work (a relative path is taken from /work),
	 * up to `max_bytes`. Throws a message a model can act on when the
	 * file is missing, outside /work, a directory, or too large.
	 */
	read_file(
		path: string,
		max_bytes: number,
	): Promise<{ path: string; content: Buffer }>;
	/**
	 * The address at the provider where what listens on `port` in the
	 * sandbox can be opened from outside, good for at least `seconds`.
	 * Whoever has the address can open it. Throws on an adapter without
	 * `previews`.
	 */
	preview(port: number, seconds: number): Promise<string>;
	/**
	 * Stops the sandbox without deleting it: its files stay, and it
	 * starts again on its next command.
	 */
	stop(): Promise<void>;
	/** Deletes the sandbox and its grant, retrying a few times. */
	destroy(): Promise<void>;
};

/** What happened to a run's sandbox. */
export type SandboxChange =
	| 'created'
	| 'started'
	| 'stopped'
	| 'deleted';

/** Where an adapter's sandboxes run, and the key that reaches it. */
export type SandboxHost = {
	/** A Docker host (`ssh://user@box`) or a provider's API URL. */
	base_url: string | null;
	/** The provider's API key; null for hosts that need none. */
	key: string | null;
};

export type SandboxAdapter = {
	/**
	 * Whether sandboxes reach the gateway, which adds connection keys by
	 * reference and carries Git. Without it a sandbox has no keys at all.
	 */
	readonly key_references: boolean;
	/**
	 * Whether the provider's own proxy adds a GitHub App installation
	 * token, from the grant's Git connection, to the sandbox's requests
	 * to GitHub, so Git works with no gateway and no token in the
	 * sandbox. A sandbox that sets this gets no other keys.
	 */
	readonly provider_git: boolean;
	/**
	 * Whether a sandbox's port can be opened from outside at an address
	 * of the provider's own (`Sandbox.preview`).
	 */
	readonly previews: boolean;
	open(input: {
		host: SandboxHost;
		run_id: string;
		workspace_id: string;
		settings: SandboxSettings;
		/** Keys the run may use through the gateway (gateway network). */
		grant: SandboxGrant | null;
		/**
		 * Told when the sandbox is created, started again, stopped or
		 * deleted, so its time can be recorded. Not told when a sandbox
		 * is found already running.
		 */
		on_change?: (change: SandboxChange) => void;
	}): Sandbox;
	/** Sandboxes and grants on a host, for the sweep. */
	list(host: SandboxHost): Promise<{
		sandboxes: {
			run_id: string;
			workspace_id: string;
			name: string;
		}[];
		grants: string[];
	}>;
	/** Removes a run's sandbox and grant (sweep). */
	remove(host: SandboxHost, run_id: string): Promise<void>;
	/**
	 * Checks the host answers. Its CPUs and memory, for sizing how many
	 * sandboxes fit; null where the provider has no fixed size.
	 */
	info(
		host: SandboxHost,
	): Promise<{ cpus: number | null; memory_mb: number | null }>;
};
