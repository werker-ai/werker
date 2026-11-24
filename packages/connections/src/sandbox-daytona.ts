import { Daytona } from '@daytona/sdk';
import {
	max_output_bytes,
	read_file_result,
	read_file_script,
} from './sandbox-files.ts';
import { sandbox_scope } from './sandbox-scope.ts';
import type {
	Sandbox,
	SandboxAdapter,
	SandboxHost,
	SandboxSettings,
	ShellResult,
} from './sandbox.ts';

/** What the adapter uses of one Daytona sandbox. */
type RemoteSandbox = {
	name: string;
	state?: string;
	labels: Record<string, string>;
	start(timeout?: number): Promise<void>;
	stop(timeout?: number): Promise<void>;
	delete(timeout?: number): Promise<void>;
	process: {
		executeCommand(
			command: string,
			cwd?: string,
			env?: Record<string, string>,
			timeout?: number,
		): Promise<{ exitCode: number; result: string }>;
	};
};

/** A sandbox's size on Daytona: whole CPUs and whole GiB. */
type DaytonaResources = { cpu?: number; memory?: number };

/** What the adapter uses of the Daytona client. */
export type DaytonaClient = {
	create(
		params: {
			name: string;
			image: string;
			labels: Record<string, string>;
			envVars: Record<string, string>;
			autoStopInterval: number;
			resources?: DaytonaResources;
			networkBlockAll?: boolean;
			domainAllowList?: string;
		},
		options?: { timeout?: number },
	): Promise<RemoteSandbox>;
	get(name: string): Promise<RemoteSandbox>;
	list(query?: {
		labels?: Record<string, string>;
	}): AsyncIterable<RemoteSandbox>;
};

const { prefix, run_label } = sandbox_scope(
	process.env.WERKER_SANDBOX_NAMESPACE,
);

/** Marks every sandbox of this install, so the sweep can list them. */
const scope_label = 'werker.scope';
const tenant_label = 'werker.tenant';

/** A first create pulls the image, which can take minutes. */
const create_timeout_seconds = 600;
const start_timeout_seconds = 120;
const delete_attempts = 3;

/** Separates the command's own output from what the wrapper reports. */
const result_marker = '#werker-result';

const sandbox_name = (run_id: string) => `${prefix}-run-${run_id}`;

const encode = (text: string) =>
	Buffer.from(text, 'utf8').toString('base64');

const quote = (value: string) =>
	`'${value.replaceAll("'", `'\\''`)}'`;

function failure_status(cause: unknown) {
	return cause instanceof Error && 'statusCode' in cause
		? cause.statusCode
		: undefined;
}

const is_missing = (cause: unknown) =>
	failure_status(cause) === 404 ||
	(cause instanceof Error && cause.name === 'DaytonaNotFoundError');

/**
 * Daytona returns one output stream and its own idea of the exit code,
 * so the command runs inside a wrapper that reports the exit code,
 * stdout and stderr itself. Both the command and the wrapper travel as
 * base64: nothing in a command can end the quoting around it.
 */
function wrap(command: string) {
	const script = [
		'o=$(mktemp); e=$(mktemp)',
		`sh -c "$(echo ${encode(command)} | base64 -d)" >"$o" 2>"$e" </dev/null`,
		'c=$?',
		`printf '\\n%s\\n%s\\n' '${result_marker}' "$c"`,
		`head -c ${max_output_bytes} "$o" | base64 | tr -d '\\n'; echo`,
		`head -c ${max_output_bytes} "$e" | base64 | tr -d '\\n'; echo`,
		'rm -f "$o" "$e"',
	].join('\n');

	return `sh -c 'echo ${encode(script)} | base64 -d | sh'`;
}

/** What the wrapper reported; the raw reply when it never got to. */
function unwrap(reply: {
	exitCode: number;
	result: string;
}): ShellResult {
	const at = reply.result.lastIndexOf(`${result_marker}\n`);

	const [code, out, err] =
		at < 0
			? []
			: reply.result.slice(at + result_marker.length + 1).split('\n');

	if (code === undefined || !/^\d+$/.test(code)) {
		return {
			stdout: '',
			stderr: reply.result,
			exit_code: reply.exitCode || 1,
		};
	}

	const stdout = Buffer.from(out ?? '', 'base64');
	const stderr = Buffer.from(err ?? '', 'base64');

	const cut =
		Math.max(stdout.length, stderr.length) >= max_output_bytes;

	return {
		stdout: stdout.toString(),
		stderr:
			stderr.toString() +
			(cut ? `\n[output cut at ${max_output_bytes} bytes]` : ''),
		exit_code: Number(code),
	};
}

/**
 * Rejects when `signal` aborts. Daytona has no cancel for a command, so
 * the command itself runs on in the sandbox until that is deleted.
 */
function until_aborted<Value>(
	work: Promise<Value>,
	signal: AbortSignal | undefined,
) {
	if (!signal) return work;
	signal.throwIfAborted();

	return new Promise<Value>((resolve, reject) => {
		const stop = () => reject(signal.reason);

		signal.addEventListener('abort', stop, { once: true });
		work
			.then(resolve, reject)
			.finally(() => signal.removeEventListener('abort', stop));
	});
}

/**
 * Daytona's own network limits: block everything, or allow the listed
 * sites. `.example.com` (a site and its subdomains) is `example.com`
 * and `*.example.com` there.
 */
function network(settings: SandboxSettings) {
	// Daytona's own default: its account tier decides what is reached.
	if (settings.network === 'open') return {};

	if (settings.network === 'none' || !settings.allowed_hosts.length)
		return { networkBlockAll: true };

	return {
		domainAllowList: settings.allowed_hosts
			.flatMap((host) =>
				host.startsWith('.') ? [host.slice(1), `*${host}`] : [host],
			)
			.join(','),
	};
}

/** Daytona sizes sandboxes in whole CPUs and whole GiB. */
function resources(settings: SandboxSettings) {
	const cpu = settings.cpus
		? Math.max(1, Math.ceil(settings.cpus))
		: null;

	const memory = settings.memory_mb
		? Math.max(1, Math.ceil(settings.memory_mb / 1024))
		: null;

	const sized: DaytonaResources = {};

	if (cpu) sized.cpu = cpu;

	if (memory) sized.memory = memory;

	return cpu || memory ? { resources: sized } : {};
}

/**
 * Daytona still returns a sandbox while it deletes it, and for a while
 * after: neither is a sandbox to use, or one the sweep should remove.
 */
const is_gone = (remote: RemoteSandbox) =>
	remote.state === 'destroyed' || remote.state === 'destroying';

async function find(client: DaytonaClient, run_id: string) {
	try {
		const found = await client.get(sandbox_name(run_id));

		return is_gone(found) ? null : found;
	} catch (cause) {
		if (is_missing(cause)) return null;
		throw cause;
	}
}

/**
 * Deletes a run's sandbox; one already gone counts as deleted. Says
 * whether there was a sandbox to delete.
 */
async function remove_run(client: DaytonaClient, run_id: string) {
	let last = '';

	for (let attempt = 1; attempt <= delete_attempts; attempt++) {
		try {
			const found = await find(client, run_id);

			if (found) await found.delete();

			return found !== null;
		} catch (cause) {
			if (is_missing(cause)) return false;
			last = cause instanceof Error ? cause.message : String(cause);
			await new Promise((done) => setTimeout(done, attempt * 1000));
		}
	}

	throw new Error(
		`sandbox delete failed after ${delete_attempts} tries: ${last}`,
	);
}

/**
 * Daytona (hosted): each run gets its own Daytona sandbox, named after
 * the run so a restarted worker finds it again. It never stops on its
 * own (a long command must not be cut off); the worker stops and
 * deletes it, and the sweep removes any left behind.
 *
 * Daytona cannot reach the gateway, so there are no key references and
 * no Git through it: network `gateway` becomes Daytona's own allowlist
 * of the same sites, with no keys.
 *
 * `connect` builds the client for an API key; tests pass their own.
 */
export function daytona_adapter(
	connect: (key: string) => DaytonaClient = (key) =>
		new Daytona({ apiKey: key }).v0,
): SandboxAdapter {
	let last: { key: string; client: DaytonaClient } | undefined;

	const client_for = (host: SandboxHost) => {
		if (!host.key)
			throw new Error(
				'Daytona needs an API key: add one in Admin → Sandboxes.',
			);

		if (last?.key !== host.key)
			last = { key: host.key, client: connect(host.key) };

		return last.client;
	};

	return {
		key_references: false,

		open({ host, run_id, tenant_id, settings, on_change }) {
			const name = sandbox_name(run_id);
			let ready: Promise<RemoteSandbox> | undefined;

			const ensure = async () => {
				const client = client_for(host);
				let remote = await find(client, run_id);

				if (remote && remote.state !== 'started') {
					await remote.start(start_timeout_seconds);
					on_change?.('started');
				}

				const found = remote !== null;

				remote ??= await client
					.create(
						{
							name,
							image: settings.image,
							labels: {
								[scope_label]: prefix,
								[run_label]: run_id,
								[tenant_label]: tenant_id,
							},
							envVars: { WERKER_RUN_ID: run_id },
							autoStopInterval: 0,
							...resources(settings),
							...network(settings),
						},
						{ timeout: create_timeout_seconds },
					)
					.catch(async (cause: unknown) => {
						// Another claim of this run created it first.
						const existing =
							failure_status(cause) === 409
								? await find(client, run_id)
								: null;

						if (!existing) throw cause;

						return existing;
					});

				if (!found) on_change?.('created');

				const made =
					await remote.process.executeCommand('mkdir -p /work');

				if (made.exitCode !== 0) {
					throw new Error(
						`sandbox create failed: /work: ${made.result.trim()}`,
					);
				}

				return remote;
			};

			const run = async (command: string, signal?: AbortSignal) => {
				ready ??= ensure().catch((cause: unknown) => {
					ready = undefined;
					throw cause;
				});

				const remote = await until_aborted(ready, signal);

				return unwrap(
					await until_aborted(
						remote.process.executeCommand(
							wrap(command),
							'/work',
							undefined,
							0,
						),
						signal,
					),
				);
			};

			const sandbox: Sandbox = {
				name,
				// No gateway holds grants for a Daytona sandbox.
				async refresh_grant() {},
				shell: run,
				async read_file(path, max_bytes) {
					return read_file_result(
						path,
						max_bytes,
						await run(
							`sh -c ${quote(read_file_script)} sh ${quote(path)} ${max_bytes}`,
						),
					);
				},
				async stop() {
					// A sandbox never created has nothing to stop.
					if (!ready) return;

					const remote = await ready;

					ready = undefined;
					await remote.stop();
					on_change?.('stopped');
				},
				async destroy() {
					await ready?.catch(() => {});

					if (await remove_run(client_for(host), run_id))
						on_change?.('deleted');
				},
			};

			return sandbox;
		},

		async list(host) {
			const sandboxes: {
				run_id: string;
				tenant_id: string;
				name: string;
			}[] = [];

			for await (const remote of client_for(host).list({
				labels: { [scope_label]: prefix },
			})) {
				const run_id = remote.labels[run_label];
				const tenant_id = remote.labels[tenant_label];

				if (run_id && tenant_id && !is_gone(remote))
					sandboxes.push({ run_id, tenant_id, name: remote.name });
			}

			return { sandboxes, grants: [] };
		},

		async remove(host, run_id) {
			await remove_run(client_for(host), run_id);
		},

		/** Daytona has no host to size: this only checks the key works. */
		async info(host) {
			const listed = client_for(host)
				.list({ labels: { [scope_label]: prefix } })
				[Symbol.asyncIterator]();

			await listed.next();
			await listed.return?.();

			return { cpus: null, memory_mb: null };
		},
	};
}

export const daytona: SandboxAdapter = daytona_adapter();
