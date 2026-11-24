import { docker_cloud_size, type JsonValue } from '@werkerai/domain';
import * as v from 'valibot';
import {
	check_file_result,
	check_file_script,
} from './sandbox-files.ts';
import { sandbox_scope } from './sandbox-scope.ts';
import type {
	Sandbox,
	SandboxAdapter,
	SandboxHost,
	SandboxSettings,
	ShellResult,
} from './sandbox.ts';

/** Where a Docker access token is exchanged for an API token. */
const token_url = 'https://hub.docker.com/v2/auth/token';

/** What the adapter reads of one Docker cloud sandbox. */
const remote_schema = v.object({
	/** `sandboxes/<uid>`: what every path names it by. */
	name: v.string(),
	displayName: v.optional(v.string()),
	core: v.optional(
		v.object({
			status: v.optional(v.string()),
			labels: v.optional(v.record(v.string(), v.string())),
			endpoint: v.optional(v.object({ uri: v.optional(v.string()) })),
		}),
	),
});

type Remote = v.InferOutput<typeof remote_schema>;

const list_schema = v.object({
	sandboxes: v.optional(v.array(remote_schema), []),
	nextPageToken: v.optional(v.string(), ''),
});

const error_schema = v.object({ message: v.string() });
const token_schema = v.object({ access_token: v.string() });
const claims_schema = v.object({ exp: v.number() });

const policy_schema = v.object({
	effective: v.optional(
		v.object({
			allowNetworks: v.optional(
				v.array(v.object({ network: v.string() })),
				[],
			),
		}),
	),
});

const credential_schema = v.object({
	token: v.string(),
	expireTime: v.optional(v.string()),
});

/** Docker leaves a zero exit code and empty output out of a reply. */
const exec_schema = v.object({
	stdout: v.optional(v.string(), ''),
	stderr: v.optional(v.string(), ''),
	exitCode: v.optional(v.number(), 0),
});

const process_schema = v.object({ name: v.string() });

const output_schema = v.object({
	chunks: v.optional(
		v.array(
			v.object({
				stream: v.optional(v.string()),
				data: v.optional(v.string(), ''),
			}),
		),
		[],
	),
	nextResumeFrom: v.optional(v.union([v.string(), v.number()])),
	exited: v.optional(
		v.object({ exitCode: v.optional(v.number(), 0) }),
	),
});

type Reply = { status: number; etag: string | null; text: string };

type RequestHeaders = {
	authorization?: string;
	'content-type'?: string;
	'if-match'?: string;
};

type RequestInit = {
	method: string;
	headers: RequestHeaders;
	body?: string;
};

/** The part of `fetch` the adapter uses. */
export type DockerCloudRequest = (
	url: string,
	init: RequestInit,
) => Promise<Response>;

type Request = (
	method: string,
	path: string,
	options?: { body?: JsonValue; if_match?: string | null },
) => Promise<Reply>;

const { prefix, run_label } = sandbox_scope(
	process.env.WERKER_SANDBOX_NAMESPACE,
);

/** Marks every sandbox of this install, so the sweep can list them. */
const scope_label = 'werker.scope';
const tenant_label = 'werker.tenant';

const create_timeout_ms = 600_000;
const settle_timeout_ms = 180_000;
const poll_ms = 1000;
const delete_attempts = 3;

/** A command's output is read this soon, then half as often each time. */
const first_poll_ms = 100;
const slowest_poll_ms = 2000;

/** Reads of a running command that may fail in a row before it does. */
const poll_failures = 5;

/** Renew a token this long before Docker stops accepting it. */
const renew_before_ms = 60_000;

/**
 * Docker ends a sandbox's session after 24 hours at most. It is then
 * stopped, keeping its files and memory at no charge, and starts again
 * on its next command.
 */
const session_seconds = 86_400;

/**
 * The most of each output stream one command returns. Docker drops
 * output past about 8 MB a command, so each stream stays under half.
 */
export const docker_cloud_output_bytes = 3 * 1024 * 1024;

const sandbox_name = (run_id: string) => `${prefix}-run-${run_id}`;

const wait = (ms: number) =>
	new Promise<void>((done) => setTimeout(done, ms));

class DockerCloudError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = 'DockerCloudError';
		this.status = status;
	}
}

/** A reply's JSON as `schema` describes it; null when it is not that. */
function parsed<Schema extends v.GenericSchema>(
	schema: Schema,
	text: string,
) {
	const result = v.safeParse(
		v.pipe(v.string(), v.parseJson(), schema),
		text,
	);

	return result.success ? result.output : null;
}

function failure(what: string, reply: Reply) {
	const said =
		parsed(error_schema, reply.text)?.message ??
		`HTTP ${reply.status}`;

	return new DockerCloudError(
		reply.status,
		`${what} failed: ${said}`,
	);
}

async function read(response: Response): Promise<Reply> {
	return {
		status: response.status,
		etag: response.headers.get('etag'),
		text: await response.text(),
	};
}

/** When a token stops working: its own expiry, or five minutes. */
function token_expiry(token: string) {
	const claims = parsed(
		claims_schema,
		Buffer.from(token.split('.')[1] ?? '', 'base64url').toString(),
	);

	return claims ? claims.exp * 1000 : Date.now() + 5 * 60_000;
}

/**
 * The saved key is `<Docker ID>:<access token>`: the exchange needs
 * both. A Docker ID has no colon.
 */
function credentials(host: SandboxHost) {
	const at = host.key?.indexOf(':') ?? -1;

	if (!host.key || at < 1 || at === host.key.length - 1)
		throw new Error(
			'Docker cloud sandboxes need a Docker ID and an access token: add them in Admin → Sandboxes.',
		);

	return {
		key: host.key,
		identifier: host.key.slice(0, at),
		secret: host.key.slice(at + 1),
	};
}

/**
 * Docker's inline policy: deny rules win over allow rules, and the
 * account's own policy applies too. `**` denied blocks everything.
 * `.example.com` (a site and its subdomains) is `example.com` and
 * `**.example.com` there.
 */
function network(
	settings: SandboxSettings,
):
	| { mode: 'denyAll'; denyNetworks: string[] }
	| { mode: 'denyAll'; allowNetworks: string[] }
	| null {
	// No policy of the sandbox's own: the Docker account's applies,
	// which allows every site unless the account was changed.
	if (settings.network === 'open') return null;

	if (settings.network === 'none' || !settings.allowed_hosts.length)
		return { mode: 'denyAll', denyNetworks: ['**'] };

	return {
		mode: 'denyAll',
		allowNetworks: settings.allowed_hosts.flatMap((host) =>
			host.startsWith('.') ? [host.slice(1), `**${host}`] : [host],
		),
	};
}

/**
 * Runs the command with its output in files, then prints them. A
 * process the command leaves running would otherwise hold the output
 * open, and the command would never be reported finished.
 */
const wrapper = [
	'o=$(mktemp); e=$(mktemp)',
	'sh -c "$1" >"$o" 2>"$e" </dev/null',
	'c=$?',
	'head -c "$2" "$o"; head -c "$2" "$e" >&2',
	'if [ $(wc -c <"$o") -gt "$2" ] || [ $(wc -c <"$e") -gt "$2" ]; then printf \'\\n[output cut at %s bytes]\' "$2" >&2; fi',
	'rm -f "$o" "$e"',
	'exit "$c"',
].join('\n');

const decode = (value: string) => Buffer.from(value, 'base64');

/** Rejects when `signal` aborts; the work itself goes on. */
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

/** Headers for a call with this token, and a JSON body when there is one. */
function headers_for(
	token: string,
	has_body: boolean,
): RequestHeaders {
	const authorization = `Bearer ${token}`;

	return has_body
		? { authorization, 'content-type': 'application/json' }
		: { authorization };
}

/**
 * Docker Cloud Sandboxes (hosted): each run gets its own microVM,
 * named after the run so a restarted worker finds it again. Docker
 * stops it after 24 hours at most; a stopped sandbox keeps its files
 * and starts again on its next command.
 *
 * It cannot reach the gateway, so there are no key references and no
 * Git through it: network `gateway` becomes Docker's own allowlist of
 * the same sites, with no keys.
 *
 * `request` is `fetch`; tests pass their own.
 */
export function docker_cloud_adapter(
	request: DockerCloudRequest = fetch,
): SandboxAdapter {
	let session:
		| { key: string; token: string; expires_at: number }
		| undefined;

	const api_token = async (host: SandboxHost, fresh = false) => {
		const { key, identifier, secret } = credentials(host);

		if (
			!fresh &&
			session?.key === key &&
			session.expires_at - renew_before_ms > Date.now()
		)
			return session.token;

		const reply = await read(
			await request(token_url, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ identifier, secret }),
			}),
		);

		const token = parsed(token_schema, reply.text)?.access_token;

		if (reply.status !== 200 || !token) {
			throw new DockerCloudError(
				reply.status,
				reply.status === 401
					? 'Docker refused the Docker ID and access token.'
					: failure('Docker sign-in', reply).message,
			);
		}

		session = { key, token, expires_at: token_expiry(token) };

		return token;
	};

	/** Calls Docker's API for a host, signing in again once on a 401. */
	const api = (host: SandboxHost): Request => {
		if (!host.base_url)
			throw new Error('Docker cloud sandboxes have no API address.');

		const base = host.base_url.replace(/\/$/, '');

		return async (method, path, options = {}) => {
			const send = async (token: string) => {
				const headers = headers_for(
					token,
					options.body !== undefined,
				);

				const init: RequestInit = { method, headers };

				if (options.if_match) headers['if-match'] = options.if_match;

				if (options.body !== undefined)
					init.body = JSON.stringify(options.body);

				return read(await request(`${base}${path}`, init));
			};

			const reply = await send(await api_token(host));

			return reply.status === 401
				? send(await api_token(host, true))
				: reply;
		};
	};

	/** A sandbox and the version Docker wants named to change it. */
	const get = async (call: Request, name: string) => {
		const reply = await call('GET', `/v1/${name}`);

		if (reply.status === 404) return null;

		const remote = parsed(remote_schema, reply.text);

		if (reply.status !== 200 || !remote)
			throw failure('sandbox read', reply);

		return { remote, etag: reply.etag };
	};

	/** Every sandbox on the account, a page at a time. */
	const all = async (call: Request, filter?: string) => {
		const found: Remote[] = [];
		let page = '';

		do {
			const query = new URLSearchParams({ pageSize: '100' });

			if (filter) query.set('filter', filter);

			if (page) query.set('pageToken', page);

			const reply = await call('GET', `/v1/sandboxes?${query}`);
			const body = parsed(list_schema, reply.text);

			if (reply.status !== 200 || !body)
				throw failure('sandbox list', reply);

			found.push(...body.sandboxes);
			page = body.nextPageToken;
		} while (page);

		return found;
	};

	/** Docker still lists a sandbox while it deletes it. */
	const is_gone = (remote: Remote) =>
		remote.core?.status === 'deleting';

	const find = async (call: Request, run_id: string) => {
		const name = sandbox_name(run_id);
		const listed = await all(call, `display_name=${name}`);

		return (
			listed.find(
				(remote) => remote.displayName === name && !is_gone(remote),
			) ?? null
		);
	};

	/** Waits until the sandbox is running or stopped, not on its way. */
	const settled = async (
		call: Request,
		remote: Remote,
		timeout_ms: number,
	) => {
		const until = Date.now() + timeout_ms;
		let current = remote;

		for (;;) {
			const status = current.core?.status;

			if (status === 'running' || status === 'stopped')
				return current;

			if (status === 'failed' || status === 'deleting')
				throw new Error(`sandbox ${status}: ${current.name}`);

			if (Date.now() > until)
				throw new Error(
					`sandbox still ${status ?? 'unknown'} after ${timeout_ms / 1000} s: ${current.name}`,
				);

			await wait(poll_ms);

			const next = await get(call, current.name);

			if (!next) throw new Error(`sandbox gone: ${current.name}`);
			current = next.remote;
		}
	};

	/**
	 * Allowed sites hold only when the account denies everything else:
	 * an account that allows every site lets a sandbox reach them all,
	 * whatever its own policy allows.
	 */
	const check_allowlist = async (call: Request) => {
		const reply = await call('GET', '/v1/network-policies');
		const policy = parsed(policy_schema, reply.text);

		if (reply.status !== 200 || !policy)
			throw failure('network policy read', reply);

		const open = policy.effective?.allowNetworks.some(
			(rule) => rule.network === '**',
		);

		if (open)
			throw new Error(
				'The Docker account allows sandboxes to reach every site, so the allowed sites cannot be enforced. Run `sbx --cloud policy init deny-all` for the account, or set the sandbox network to none.',
			);
	};

	/** Deletes a run's sandbox; says whether there was one to delete. */
	const remove_run = async (host: SandboxHost, run_id: string) => {
		const call = api(host);
		let last = '';

		for (let attempt = 1; attempt <= delete_attempts; attempt++) {
			try {
				const found = await find(call, run_id);

				if (!found) return false;

				const current = await get(call, found.name);

				if (!current || is_gone(current.remote)) return false;

				const reply = await call(
					'DELETE',
					`/v1/${found.name}?force=true`,
					{ if_match: current.etag },
				);

				if (reply.status === 404) return false;

				if (reply.status >= 300)
					throw failure('sandbox delete', reply);

				return true;
			} catch (cause) {
				last = cause instanceof Error ? cause.message : String(cause);
				await wait(attempt * 1000);
			}
		}

		throw new Error(
			`sandbox delete failed after ${delete_attempts} tries: ${last}`,
		);
	};

	return {
		key_references: false,

		open({ host, run_id, tenant_id, settings, on_change }) {
			const name = sandbox_name(run_id);
			let ready: Promise<Remote> | undefined;

			let access: { token: string; expires_at: number } | undefined;

			/** A short-lived token for the sandbox's own endpoint. */
			const endpoint_token = async (
				remote: Remote,
				fresh = false,
			) => {
				if (
					!fresh &&
					access &&
					access.expires_at - renew_before_ms > Date.now()
				)
					return access.token;

				const reply = await api(host)(
					'POST',
					`/v1/${remote.name}/endpoint-credentials`,
					{
						body: {
							permissions: ['sandboxesExec', 'sandboxesFilesRead'],
							ttl: '300s',
						},
					},
				);

				const credential = parsed(credential_schema, reply.text);

				if (reply.status !== 200 || !credential)
					throw failure('sandbox credential', reply);

				const expires = Date.parse(credential.expireTime ?? '');

				access = {
					token: credential.token,
					expires_at: Number.isNaN(expires)
						? Date.now() + 5 * 60_000
						: expires,
				};

				return access.token;
			};

			/** Calls the sandbox's own endpoint, renewing its token once. */
			const endpoint = async (
				remote: Remote,
				path: string,
				method: 'GET' | 'POST',
				body?: JsonValue,
			) => {
				const uri = remote.core?.endpoint?.uri?.replace(/\/$/, '');

				if (!uri)
					throw new Error(`sandbox has no endpoint: ${remote.name}`);

				const send = async (token: string) => {
					const init: RequestInit = {
						method,
						headers: headers_for(token, body !== undefined),
					};

					if (body !== undefined) init.body = JSON.stringify(body);

					return request(`${uri}${path}`, init);
				};

				const response = await send(await endpoint_token(remote));

				// Refused before anything ran: safe to send again.
				return response.status === 401
					? send(await endpoint_token(remote, true))
					: response;
			};

			/** Runs a short command in one request. */
			const exec = async (
				remote: Remote,
				cmd: string[],
			): Promise<ShellResult> => {
				const reply = await read(
					await endpoint(remote, '/v1/processes/exec', 'POST', {
						cmd,
					}),
				);

				const result = parsed(exec_schema, reply.text);

				if (reply.status !== 200 || !result)
					throw failure('command', reply);

				return {
					stdout: decode(result.stdout).toString(),
					stderr: decode(result.stderr).toString(),
					exit_code: result.exitCode,
				};
			};

			/**
			 * Starts a command and reads its output until it exits. One
			 * request held open for the whole command fails after five
			 * minutes, so a command of any length is polled instead.
			 */
			const run = async (
				remote: Remote,
				cmd: string[],
				signal?: AbortSignal,
			): Promise<ShellResult> => {
				signal?.throwIfAborted();

				const started = await read(
					await endpoint(remote, '/v1/processes', 'POST', {
						cmd,
						env: { WERKER_RUN_ID: run_id },
						workingDir: '/work',
					}),
				);

				const process_name = parsed(
					process_schema,
					started.text,
				)?.name;

				if (started.status >= 300 || !process_name)
					throw failure('command', started);

				const stdout: Buffer[] = [];
				const stderr: Buffer[] = [];
				let from = '0';
				let delay = first_poll_ms;
				let failures = 0;

				for (;;) {
					if (signal?.aborted) {
						// Ends the command's shell; a process it left running
						// goes on until the sandbox is deleted.
						await endpoint(
							remote,
							`/v1/${process_name}/signal`,
							'POST',
							{ signal: 'kill' },
						).catch(() => {});
						signal.throwIfAborted();
					}

					const page = await endpoint(
						remote,
						`/v1/${process_name}/output?${new URLSearchParams({ resumeFrom: from })}`,
						'GET',
					)
						.then(read)
						.catch((cause: Error) => {
							// The command runs on whether or not one read of
							// it gets through.
							if (++failures > poll_failures) throw cause;

							return null;
						});

					if (page) {
						const output = parsed(output_schema, page.text);

						if (page.status !== 200 || !output)
							throw failure('command output', page);

						failures = 0;

						for (const chunk of output.chunks) {
							(chunk.stream === 'stderr' ? stderr : stdout).push(
								decode(chunk.data),
							);
						}

						if (output.nextResumeFrom !== undefined)
							from = String(output.nextResumeFrom);

						if (output.exited) {
							return {
								stdout: Buffer.concat(stdout).toString(),
								stderr: Buffer.concat(stderr).toString(),
								exit_code: output.exited.exitCode,
							};
						}
					}

					await until_aborted(wait(delay), signal).catch(() => {});
					delay = Math.min(delay * 2, slowest_poll_ms);
				}
			};

			const create = async (call: Request) => {
				const size = docker_cloud_size(settings);
				const policy = network(settings);

				const reply = await call('POST', '/v1/sandboxes', {
					body: {
						displayName: name,
						imageRef: settings.image,
						resources: {
							cpus: size.cpus,
							memoryMib: size.memory_mb,
						},
						labels: {
							[scope_label]: prefix,
							[run_label]: run_id,
							[tenant_label]: tenant_id,
						},
						networkPolicies: policy ? [policy] : [],
						features: {
							timeouts: {
								timeout: `${session_seconds}s`,
								onTimeout: 'stop',
							},
						},
					},
				});

				// Another claim of this run created it first.
				if (reply.status === 409) {
					const existing = await find(call, run_id);

					if (existing) return { remote: existing, created: false };
				}

				const remote = parsed(remote_schema, reply.text);

				if (reply.status >= 300 || !remote)
					throw failure('sandbox create', reply);

				return { remote, created: true };
			};

			const start = async (call: Request, remote: Remote) => {
				const current = await get(call, remote.name);

				const reply = await call('POST', `/v1/${remote.name}/start`, {
					body: {},
					if_match: current?.etag ?? null,
				});

				if (reply.status >= 300)
					throw failure('sandbox start', reply);

				// The reply is the sandbox as it starts: wait for that one.
				return settled(
					call,
					parsed(remote_schema, reply.text) ?? {
						...remote,
						core: { ...remote.core, status: 'starting' },
					},
					settle_timeout_ms,
				);
			};

			const ensure = async () => {
				const call = api(host);

				if (
					settings.network === 'gateway' &&
					settings.allowed_hosts.length
				)
					await check_allowlist(call);

				let remote = await find(call, run_id);

				if (remote) {
					remote = await settled(call, remote, settle_timeout_ms);

					if (remote.core?.status === 'stopped') {
						remote = await start(call, remote);
						on_change?.('started');
					}
				} else {
					const made = await create(call);

					// A first create pulls the image, which can take minutes.
					remote = await settled(
						call,
						made.remote,
						create_timeout_ms,
					);

					if (made.created) on_change?.('created');
				}

				if (remote.core?.status !== 'running')
					throw new Error(`sandbox did not start: ${remote.name}`);

				const made = await exec(remote, ['mkdir', '-p', '/work']);

				if (made.exit_code !== 0) {
					throw new Error(
						`sandbox create failed: /work: ${made.stderr.trim()}`,
					);
				}

				return remote;
			};

			const running = () => {
				ready ??= ensure().catch((cause: Error) => {
					ready = undefined;
					throw cause;
				});

				return ready;
			};

			const sandbox: Sandbox = {
				name,
				// No gateway holds grants for a Docker cloud sandbox.
				async refresh_grant() {},
				async shell(command, signal) {
					const remote = await until_aborted(running(), signal);

					return run(
						remote,
						[
							'sh',
							'-c',
							wrapper,
							'sh',
							command,
							String(docker_cloud_output_bytes),
						],
						signal,
					);
				},
				async read_file(path, max_bytes) {
					const remote = await running();

					const checked = await exec(remote, [
						'sh',
						'-c',
						check_file_script,
						'sh',
						path,
						String(max_bytes),
					]);

					check_file_result(path, max_bytes, checked);

					const resolved = checked.stdout.trim();

					const response = await endpoint(
						remote,
						`/v1/files/content?${new URLSearchParams({ path: resolved })}`,
						'GET',
					);

					if (response.status !== 200)
						throw failure(`reading ${path}`, await read(response));

					const content = Buffer.from(await response.arrayBuffer());

					// The file may have grown since it was checked.
					if (content.length > max_bytes)
						throw new Error(
							`${path} is ${content.length} bytes; files can be at most ${max_bytes} bytes.`,
						);

					return { path: resolved, content };
				},
				async stop() {
					// A sandbox never created has nothing to stop.
					if (!ready) return;

					const remote = await ready;
					const call = api(host);

					ready = undefined;
					access = undefined;

					const current = await get(call, remote.name);

					if (!current || current.remote.core?.status !== 'running')
						return;

					// Docker takes about half a minute to finish stopping; the
					// next command waits for that before starting it again.
					const reply = await call(
						'POST',
						`/v1/${remote.name}/stop`,
						{
							body: {},
							if_match: current.etag,
						},
					);

					if (reply.status >= 300)
						throw failure('sandbox stop', reply);
					on_change?.('stopped');
				},
				async destroy() {
					await ready?.catch(() => {});

					if (await remove_run(host, run_id)) on_change?.('deleted');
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

			for (const remote of await all(api(host))) {
				const labels = remote.core?.labels ?? {};
				const run_id = labels[run_label];
				const tenant_id = labels[tenant_label];

				if (
					labels[scope_label] === prefix &&
					run_id &&
					tenant_id &&
					!is_gone(remote)
				)
					sandboxes.push({
						run_id,
						tenant_id,
						name: remote.displayName ?? remote.name,
					});
			}

			return { sandboxes, grants: [] };
		},

		async remove(host, run_id) {
			await remove_run(host, run_id);
		},

		/** Docker has no host to size: this only checks the key works. */
		async info(host) {
			const reply = await api(host)(
				'GET',
				'/v1/sandboxes?pageSize=1',
			);

			if (reply.status !== 200) throw failure('Docker check', reply);

			return { cpus: null, memory_mb: null };
		},
	};
}

export const docker_cloud: SandboxAdapter = docker_cloud_adapter();
