import { Daytona } from '@daytona/sdk';
import { until_aborted } from './abort.ts';
import {
	daytona_git_store,
	git_mount,
	type DaytonaSecrets,
} from './daytona-git.ts';
import {
	max_output_bytes,
	read_file_result,
	read_file_script,
} from './files.ts';
import { remove_git_access, run_git_access } from './git-access.ts';
import {
	delete_attempts,
	sandbox_scope,
	scope_label,
	workspace_label,
} from './scope.ts';
import type {
	Sandbox,
	SandboxAdapter,
	SandboxHost,
	SandboxSettings,
	ShellResult,
} from './types.ts';

/** What the adapter uses of one Daytona sandbox. */
type RemoteSandbox = {
	name: string;
	state?: string;
	labels: Record<string, string>;
	start(timeout?: number): Promise<void>;
	stop(timeout?: number): Promise<void>;
	delete(timeout?: number): Promise<void>;
	/** An address for a port with its access token in it. */
	getSignedPreviewUrl(
		port: number,
		expires_in_seconds?: number,
	): Promise<{ url: string }>;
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
			/** Env var name to a Secret's name: GH_TOKEN, for Git. */
			secrets?: Record<string, string>;
		},
		options?: { timeout?: number },
	): Promise<RemoteSandbox>;
	get(name: string): Promise<RemoteSandbox>;
	list(query?: {
		labels?: Record<string, string>;
	}): AsyncIterable<RemoteSandbox>;
	secret: DaytonaSecrets;
};

const { prefix, run_label, sandbox_name } = sandbox_scope(
	process.env.WERKER_SANDBOX_NAMESPACE,
);

/** A first create pulls the image, which can take minutes. */
const create_timeout_seconds = 600;
const start_timeout_seconds = 120;

/** Separates the command's own output from what the wrapper reports. */
const result_marker = '#werker-result';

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

const git_store = (client: DaytonaClient) =>
	daytona_git_store(client.secret, is_missing);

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

type OpenInput = Parameters<SandboxAdapter['open']>[0];

/**
 * Creates the run's sandbox. When another claim of the run created it
 * first, that one is the run's sandbox.
 */
function create_remote(
	client: DaytonaClient,
	{ run_id, workspace_id, settings }: OpenInput,
	git: string | undefined,
) {
	return client
		.create(
			{
				name: sandbox_name(run_id),
				image: settings.image,
				labels: {
					[scope_label]: prefix,
					[run_label]: run_id,
					[workspace_label]: workspace_id,
				},
				envVars: { WERKER_RUN_ID: run_id },
				autoStopInterval: 0,
				...resources(settings),
				...network(settings),
				...git_mount(git),
			},
			{ timeout: create_timeout_seconds },
		)
		.catch(async (cause: unknown) => {
			const existing =
				failure_status(cause) === 409
					? await find(client, run_id)
					: null;

			if (!existing) throw cause;

			return existing;
		});
}

/**
 * The run's sandbox, running and with /work: the one found, started
 * if it was stopped, or a new one.
 */
async function ensure_running(
	client: DaytonaClient,
	input: OpenInput,
	git: string | undefined,
) {
	const { run_id, on_change } = input;
	const found = await find(client, run_id);

	if (found && found.state !== 'started') {
		await found.start(start_timeout_seconds);
		on_change?.('started');
	}

	const remote = found ?? (await create_remote(client, input, git));

	if (!found) on_change?.('created');

	const made = await remote.process.executeCommand('mkdir -p /work');

	if (made.exitCode !== 0) {
		throw new Error(
			`sandbox create failed: /work: ${made.result.trim()}`,
		);
	}

	return remote;
}

/** One run's sandbox, made or started by its first command. */
function open_sandbox(
	client_for: (host: SandboxHost) => DaytonaClient,
	input: OpenInput,
): Sandbox {
	const { host, run_id, on_change } = input;
	let ready: Promise<RemoteSandbox> | undefined;

	const git = run_git_access(
		() => git_store(client_for(host)),
		sandbox_name(run_id),
		input.grant,
	);

	const ensure = async () =>
		ensure_running(
			client_for(host),
			input,
			(await git.ensure())?.name,
		);

	const running = () => {
		ready ??= ensure().catch((cause: unknown) => {
			ready = undefined;
			throw cause;
		});

		return ready;
	};

	const run = async (command: string, signal?: AbortSignal) => {
		const remote = await until_aborted(running(), signal);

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

	return {
		name: sandbox_name(run_id),
		// The run's GitHub token, which Daytona's proxy adds to requests.
		refresh_grant: (grant) => git.refresh(grant),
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
		// A signed address: it works in a browser with no header, and
		// stops working after `seconds`.
		async preview(port, seconds) {
			const remote = await running();
			const signed = await remote.getSignedPreviewUrl(port, seconds);

			return signed.url;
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
			await git.remove();
		},
	};
}

/** This install's sandboxes on Daytona, by run and workspace. */
async function listed_runs(client: DaytonaClient) {
	const sandboxes: {
		run_id: string;
		workspace_id: string;
		name: string;
	}[] = [];

	for await (const remote of client.list({
		labels: { [scope_label]: prefix },
	})) {
		const run_id = remote.labels[run_label];
		const workspace_id = remote.labels[workspace_label];

		if (run_id && workspace_id && !is_gone(remote))
			sandboxes.push({ run_id, workspace_id, name: remote.name });
	}

	return sandboxes;
}

/** Asks Daytona for the first sandbox it lists, which needs a working key. */
async function check_key(client: DaytonaClient) {
	const listed = client
		.list({ labels: { [scope_label]: prefix } })
		[Symbol.asyncIterator]();

	await listed.next();
	await listed.return?.();
}

/**
 * Daytona (hosted): each run gets its own Daytona sandbox, named after
 * the run so a restarted worker finds it again. It never stops on its
 * own (a long command must not be cut off); the worker stops and
 * deletes it, and the sweep removes any left behind.
 *
 * Daytona cannot reach the gateway, so there are no key references:
 * `gateway` is Daytona's allowlist of the same sites. Git works through
 * Daytona's proxy, which adds the run's GitHub token (`git-access.ts`).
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
		provider_git: true,
		previews: true,

		open: (input) => open_sandbox(client_for, input),

		async list(host) {
			return {
				sandboxes: await listed_runs(client_for(host)),
				grants: [],
			};
		},

		async remove(host, run_id) {
			await remove_run(client_for(host), run_id);
			await remove_git_access(
				git_store(client_for(host)),
				sandbox_name(run_id),
			);
		},

		/** Daytona has no host to size: this only checks the key works. */
		async info(host) {
			await check_key(client_for(host));

			return { cpus: null, memory_mb: null };
		},
	};
}

export const daytona: SandboxAdapter = daytona_adapter();
