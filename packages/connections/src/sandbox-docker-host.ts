import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gateway_script } from './gateway-script.ts';
import { max_output_bytes } from './sandbox-files.ts';
import { sandbox_scope } from './sandbox-scope.ts';
import type { SandboxGrant, ShellResult } from './sandbox-types.ts';

/**
 * What Werker keeps on a Docker host, through the Docker CLI: the
 * sandbox and egress networks, the gateway and each run's grant.
 */

const scope = sandbox_scope(process.env.WERKER_SANDBOX_NAMESPACE);
const { prefix } = scope;

/** The label that marks a container as a run's sandbox. */
export const run_label = scope.run_label;

/** Internal: sandboxes and the gateway, no route out. */
export const sandbox_network = `${prefix}-sandboxes`;

/** The gateway's way out. */
const egress_network = `${prefix}-egress`;
export const gateway_name = `${prefix}-gateway`;
const gateway_image = 'node:22-alpine';
const gateway_url = `http://${gateway_name}:8080`;
const delete_attempts = 3;

/**
 * Runs the Docker CLI against `host` (for example `ssh://user@box`).
 * The child gets only what it needs to reach Docker over SSH, not the
 * worker's environment. `input` is written to its stdin.
 */
export function docker(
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

export async function must(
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
export async function ensure_gateway(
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

/** The name of a run's sandbox container. */
export const sandbox_name = (run_id: string) =>
	`${prefix}-run-${run_id}`;

/** Gives the gateway a run's grant, replacing the one it had. */
export function write_grant(
	host: string | null,
	run_id: string,
	grant: SandboxGrant,
) {
	return must(
		host,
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
}

/** The runs the gateway holds a grant for. */
export async function granted_runs(host: string | null) {
	const listed = await docker(host, [
		'exec',
		gateway_name,
		'ls',
		'/run/grants',
	]);

	if (listed.exit_code !== 0) return [];

	return listed.stdout
		.split('\n')
		.map((file) => file.trim().replace(/\.json(?:\.next)?$/, ''))
		.filter(Boolean);
}

/**
 * Removes a run's sandbox, then its grant; retries the removal. Says
 * whether there was a sandbox to remove: Docker prints the name of a
 * container it removed, and nothing for one that was not there.
 */
export async function remove_run(
	host: string | null,
	run_id: string,
) {
	const name = sandbox_name(run_id);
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
export function gateway_env(
	run_id: string,
	grant: SandboxGrant | null,
) {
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
