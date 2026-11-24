import type { SandboxNetwork } from '@werkerai/domain';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gateway_script } from './gateway-script.ts';
import { daytona } from './sandbox-daytona.ts';
import { docker_cloud } from './sandbox-docker-cloud.ts';
import {
	max_output_bytes,
	read_file_result,
	read_file_script,
} from './sandbox-files.ts';
import { sandbox_scope } from './sandbox-scope.ts';
import { secret_context } from './secrets.ts';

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
	open(input: {
		host: SandboxHost;
		run_id: string;
		tenant_id: string;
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
		sandboxes: { run_id: string; tenant_id: string; name: string }[];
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

const { prefix, run_label } = sandbox_scope(
	process.env.WERKER_SANDBOX_NAMESPACE,
);

/** Internal: sandboxes and the gateway, no route out. */
const sandbox_network = `${prefix}-sandboxes`;

/** The gateway's way out. */
const egress_network = `${prefix}-egress`;
const gateway_name = `${prefix}-gateway`;
const gateway_image = 'node:22-alpine';
const gateway_url = `http://${gateway_name}:8080`;
const delete_attempts = 3;

/**
 * Runs the Docker CLI against `host` (for example `ssh://user@box`).
 * The child gets only what it needs to reach Docker over SSH, not the
 * worker's environment. `input` is written to its stdin.
 */
function docker(
	host: string | null,
	args: readonly string[],
	options: { input?: string; signal?: AbortSignal | undefined } = {},
) {
	const env: Record<string, string> = {};

	for (const key of ['PATH', 'HOME', 'SSH_AUTH_SOCK']) {
		const value = process.env[key];

		if (value) env[key] = value;
	}

	if (host) env.DOCKER_HOST = host;

	return new Promise<ShellResult>((resolve, reject) => {
		const child = spawn('docker', args, {
			env,
			stdio: ['pipe', 'pipe', 'pipe'],
			signal: options.signal,
		});

		let stdout = '';
		let stderr = '';
		let size = 0;

		const collect = (into: 'out' | 'err') => (chunk: Buffer) => {
			size += chunk.length;

			if (size > max_output_bytes) return;

			if (into === 'out') stdout += chunk.toString();
			else stderr += chunk.toString();
		};

		child.stdout.on('data', collect('out'));
		child.stderr.on('data', collect('err'));
		child.on('error', reject);
		child.on('close', (code) => {
			if (size > max_output_bytes) {
				stderr += `\n[output cut at ${max_output_bytes} bytes]`;
			}

			resolve({ stdout, stderr, exit_code: code ?? 1 });
		});
		child.stdin.end(options.input ?? '');
	});
}

async function must(
	host: string | null,
	args: readonly string[],
	what: string,
	input?: string,
) {
	const result = await docker(
		host,
		args,
		input === undefined ? {} : { input },
	);

	if (result.exit_code !== 0) {
		throw new Error(`${what} failed: ${result.stderr.trim()}`);
	}

	return result;
}

/** The gateway's identity: its program and allowlist. */
function gateway_version(allowed_hosts: readonly string[]) {
	return createHash('sha256')
		.update(gateway_script)
		.update(allowed_hosts.join(','))
		.digest('hex')
		.slice(0, 16);
}

/**
 * Makes sure the host has the sandbox network (internal: no route out)
 * and a gateway matching this allowlist. A changed allowlist replaces
 * the gateway, which drops the grants of runs in progress.
 */
async function ensure_network(
	host: string | null,
	name: string,
	internal: boolean,
) {
	const network = await docker(host, ['network', 'inspect', name]);

	if (network.exit_code === 0) return;

	const created = await docker(host, [
		'network',
		'create',
		...(internal ? ['--internal'] : []),
		name,
	]);

	if (
		created.exit_code !== 0 &&
		!created.stderr.includes('already exists')
	) {
		throw new Error(
			`network ${name} failed: ${created.stderr.trim()}`,
		);
	}
}

/**
 * Makes sure the host has the sandbox network (internal: no route out),
 * the egress network, and a gateway on both matching this allowlist.
 * Returns the gateway's address on the sandbox network. A changed
 * allowlist replaces the gateway, which drops the grants of runs in
 * progress.
 *
 * The gateway runs Werker's own program, never agent code, under
 * Docker's default runtime: gVisor cannot use Docker's DNS on custom
 * networks. It is read-only, with no capabilities.
 */
async function ensure_gateway(
	host: string | null,
	allowed_hosts: readonly string[],
) {
	await ensure_network(host, sandbox_network, true);
	await ensure_network(host, egress_network, false);
	const version = gateway_version(allowed_hosts);
	const address = `{{(index .NetworkSettings.Networks "${sandbox_network}").IPAddress}}`;

	const current = await docker(host, [
		'inspect',
		'--format',
		`{{index .Config.Labels "werker.gateway"}} {{.State.Running}} ${address}`,
		gateway_name,
	]);

	const [label, running, ip] = current.stdout.trim().split(' ');

	if (label === version && running === 'true' && ip) return ip;

	if (current.exit_code === 0) {
		await docker(host, ['rm', '--force', gateway_name]);
	}

	const created = await docker(host, [
		'run',
		'--detach',
		'--name',
		gateway_name,
		'--network',
		sandbox_network,
		'--network',
		egress_network,
		'--restart',
		'unless-stopped',
		'--read-only',
		'--cap-drop',
		'ALL',
		'--security-opt',
		'no-new-privileges',
		'--label',
		`werker.gateway=${version}`,
		'--tmpfs',
		'/run/grants:mode=0700,uid=1000',
		'--user',
		'1000',
		'--env',
		`WERKER_ALLOWED_HOSTS=${allowed_hosts.join(',')}`,
		gateway_image,
		'node',
		'-e',
		gateway_script,
	]);

	// Another run may have created it at the same time.
	if (
		created.exit_code !== 0 &&
		!created.stderr.includes('already in use')
	) {
		throw new Error(`gateway failed: ${created.stderr.trim()}`);
	}

	const started = await must(
		host,
		['inspect', '--format', address, gateway_name],
		'gateway address',
	);

	return started.stdout.trim();
}

const grant_path = (run_id: string) => `/run/grants/${run_id}.json`;

/**
 * Removes a run's sandbox, then its grant; retries the removal. Says
 * whether there was a sandbox to remove: Docker prints the name of a
 * container it removed, and nothing for one that was not there.
 */
async function remove_run(host: string | null, run_id: string) {
	const name = `${prefix}-run-${run_id}`;
	let last = '';

	for (let attempt = 1; attempt <= delete_attempts; attempt++) {
		const removed = await docker(host, ['rm', '--force', name]).catch(
			(cause: unknown) => ({
				exit_code: 1,
				stdout: '',
				stderr:
					cause instanceof Error ? cause.message : String(cause),
			}),
		);

		// Already gone counts as removed, so the grant still goes.
		if (
			removed.exit_code === 0 ||
			removed.stderr.includes('No such container')
		) {
			// No gateway (network none) is fine.
			await docker(host, [
				'exec',
				gateway_name,
				'rm',
				'-f',
				grant_path(run_id),
				`${grant_path(run_id)}.next`,
			]).catch(() => undefined);

			return removed.stdout.includes(name);
		}

		last = removed.stderr.trim();
		await new Promise((done) => setTimeout(done, attempt * 1000));
	}

	throw new Error(
		`sandbox delete failed after ${delete_attempts} tries: ${last}`,
	);
}

/** Environment that points a sandbox at the gateway. */
function gateway_env(run_id: string, grant: SandboxGrant | null) {
	const variables = [
		['HTTP_PROXY', gateway_url],
		['HTTPS_PROXY', gateway_url],
		['http_proxy', gateway_url],
		['https_proxy', gateway_url],
		['NO_PROXY', gateway_name],
		['no_proxy', gateway_name],
		// Node's built-in fetch uses the proxy variables only with this.
		['NODE_USE_ENV_PROXY', '1'],
		['WERKER_GATEWAY', gateway_url],
		['WERKER_RUN_ID', run_id],
	];

	if (grant) {
		variables.push(
			['WERKER_RUN_TOKEN', grant.token],
			[
				'WERKER_CONNECTIONS',
				Object.keys(grant.connections).join(','),
			],
		);
	}

	return variables.flatMap(([name, value]) => [
		'--env',
		`${name}=${value}`,
	]);
}

/**
 * Docker with gVisor (`runsc`): each run gets its own container, named
 * after the run so a restarted worker finds it again. With network
 * `none` it has no network; with `gateway` it can reach only the
 * gateway, which forwards to allowed hosts and adds keys by reference.
 */
export const docker_gvisor: SandboxAdapter = {
	key_references: true,

	open({ host, run_id, tenant_id, settings, grant, on_change }) {
		const base_url = host.base_url;
		const name = `${prefix}-run-${run_id}`;
		const gateway = settings.network === 'gateway';
		let ready: Promise<void> | undefined;
		let grant_write: Promise<ShellResult> | undefined;
		let destroyed = false;

		const save_grant = async () => {
			if (!gateway || !grant || destroyed) return;
			grant_write = must(
				base_url,
				[
					'exec',
					'--interactive',
					gateway_name,
					'sh',
					'-c',
					`umask 077 && cat > ${grant_path(run_id)}.next && mv ${grant_path(run_id)}.next ${grant_path(run_id)}`,
				],
				'grant',
				JSON.stringify(grant),
			);
			await grant_write;
		};

		const ensure = async () => {
			let gateway_ip = '';

			if (gateway) {
				gateway_ip = await ensure_gateway(
					base_url,
					settings.allowed_hosts,
				);

				await save_grant();
			}

			const state = await docker(base_url, [
				'inspect',
				'--format',
				'{{.State.Running}}',
				name,
			]);

			if (state.exit_code === 0) {
				if (state.stdout.trim() !== 'true') {
					await must(base_url, ['start', name], 'sandbox start');
					on_change?.('started');
				}

				return;
			}

			await must(
				base_url,
				[
					'run',
					'--detach',
					'--name',
					name,
					'--runtime=runsc',
					'--network',
					gateway ? sandbox_network : 'none',
					'--label',
					`${run_label}=${run_id}`,
					'--label',
					`werker.tenant=${tenant_id}`,
					'--workdir',
					'/work',
					// gVisor cannot use Docker's DNS, so the gateway's
					// name goes in the sandbox's hosts file.
					...(gateway
						? [
								'--add-host',
								`${gateway_name}:${gateway_ip}`,
								...gateway_env(run_id, grant),
							]
						: []),
					...(settings.memory_mb
						? ['--memory', `${settings.memory_mb}m`]
						: []),
					...(settings.cpus ? ['--cpus', String(settings.cpus)] : []),
					...(settings.pids_limit
						? ['--pids-limit', String(settings.pids_limit)]
						: []),
					settings.image,
					'sleep',
					'infinity',
				],
				'sandbox create',
			);
			on_change?.('created');
		};

		return {
			name,
			async refresh_grant(next) {
				if (destroyed) return;
				grant = next;

				if (!ready) return;
				await ready;
				await save_grant();
			},
			async shell(command, signal) {
				ready ??= ensure().catch((cause: unknown) => {
					ready = undefined;
					throw cause;
				});
				await ready;

				return docker(base_url, ['exec', name, 'sh', '-c', command], {
					signal,
				});
			},
			async read_file(path, max_bytes) {
				ready ??= ensure().catch((cause: unknown) => {
					ready = undefined;
					throw cause;
				});
				await ready;

				const result = await docker(base_url, [
					'exec',
					name,
					'sh',
					'-c',
					read_file_script,
					'sh',
					path,
					String(max_bytes),
				]);

				return read_file_result(path, max_bytes, result);
			},
			async stop() {
				// A sandbox never created has nothing to stop.
				if (!ready) return;
				await docker(base_url, ['stop', '--time', '5', name]);
				ready = undefined;
				on_change?.('stopped');
			},
			async destroy() {
				destroyed = true;
				await grant_write?.catch(() => {});

				if (await remove_run(base_url, run_id))
					on_change?.('deleted');
			},
		};
	},

	async list({ base_url }) {
		const containers = await must(
			base_url,
			[
				'ps',
				'--all',
				'--filter',
				`label=${run_label}`,
				'--format',
				`{{.Label "${run_label}"}} {{.Label "werker.tenant"}}`,
			],
			'sandbox list',
		);

		const sandboxes = containers.stdout
			.split('\n')
			.map((line) => line.trim().split(' '))
			.flatMap(([run_id, tenant_id]) =>
				run_id && tenant_id
					? [{ run_id, tenant_id, name: `${prefix}-run-${run_id}` }]
					: [],
			);

		const listed = await docker(base_url, [
			'exec',
			gateway_name,
			'ls',
			'/run/grants',
		]);

		const grants =
			listed.exit_code === 0
				? listed.stdout
						.split('\n')
						.map((file) =>
							file.trim().replace(/\.json(?:\.next)?$/, ''),
						)
						.filter(Boolean)
				: [];

		return { sandboxes, grants };
	},

	async remove(host, run_id) {
		await remove_run(host.base_url, run_id);
	},

	async info({ base_url }) {
		const result = await must(
			base_url,
			['info', '--format', '{{.NCPU}} {{.MemTotal}}'],
			'host check',
		);

		const [cpus, bytes] = result.stdout.trim().split(' ').map(Number);

		if (!cpus || !bytes) {
			throw new Error(
				`host check: unexpected "${result.stdout.trim()}"`,
			);
		}

		return { cpus, memory_mb: Math.round(bytes / 1024 / 1024) };
	},
};

/**
 * What the instance's sandbox provider key is sealed under: it belongs
 * to the install, not to a tenant.
 */
export const sandbox_key_context = () =>
	secret_context('instance', 'sandbox-key');

/** Sandbox adapters by connection adapter name. */
export const sandbox_adapters = {
	'docker-gvisor': docker_gvisor,
	daytona,
	'docker-cloud': docker_cloud,
} satisfies Record<string, SandboxAdapter>;
