import {
	ALL_TRAFFIC,
	CommandExitError,
	Sandbox as Remote,
	SandboxNotFoundError,
	type SandboxInfo,
	type SandboxNetworkOpts,
} from 'e2b';
import * as v from 'valibot';
import { until_aborted } from './abort.ts';
import { max_output_bytes } from './files.ts';
import {
	delete_attempts,
	sandbox_scope,
	scope_label,
	workspace_label,
} from './scope.ts';
import { read_sandbox_file } from './transfer.ts';
import type {
	SandboxAdapter,
	SandboxHost,
	SandboxSettings,
	ShellResult,
} from './types.ts';

const scope = sandbox_scope(process.env.WERKER_SANDBOX_NAMESPACE);
const label = scope.run_label;
const timeout_ms = 60 * 60 * 1000;
const nonempty = v.pipe(v.string(), v.trim(), v.nonEmpty());

const templates = v.array(
	v.strictObject({
		image: nonempty,
		cpus: v.nullable(v.number()),
		memory_mb: v.nullable(v.number()),
		template: nonempty,
	}),
);

/** Match exactly, including unset limits. The provider sets resources at build time. */
export function template_for(
	settings: SandboxSettings,
	raw: string | undefined,
) {
	let value: unknown;

	try {
		value = JSON.parse(raw ?? '[]');
	} catch {
		throw new Error('WERKER_E2B_TEMPLATES must be a JSON array.');
	}

	const parsed = v.safeParse(templates, value);

	if (!parsed.success)
		throw new Error(
			'Each WERKER_E2B_TEMPLATES entry needs image, cpus, memory_mb and template.',
		);
	const { image, cpus, memory_mb } = settings;

	const matches = parsed.output.filter(
		(row) =>
			row.image === image &&
			row.cpus === cpus &&
			row.memory_mb === memory_mb,
	);

	const [match] = matches;

	if (!match || matches.length !== 1)
		throw new Error(
			`Set exactly one WERKER_E2B_TEMPLATES entry for ${image} (cpus=${cpus}, memory_mb=${memory_mb}).`,
		);

	return match.template;
}

function credentials(host: SandboxHost) {
	if (!host.key)
		throw new Error(
			'Set the E2B API key before using E2B sandboxes.',
		);

	return { apiKey: host.key };
}

export function e2b_network(settings: SandboxSettings) {
	const internet = settings.network === 'open';

	const hosts =
		settings.network === 'gateway' ? settings.allowed_hosts : [];

	const allow_out = hosts.flatMap((host) =>
		host.startsWith('.') ? [host.slice(1), `*${host}`] : [host],
	);

	const network: SandboxNetworkOpts = { allowPublicTraffic: false };

	if (allow_out.length) {
		network.denyOut = [ALL_TRAFFIC];
		network.allowOut = allow_out;
	}

	return {
		allowInternetAccess: internet || allow_out.length > 0,
		network,
	};
}

async function find(host: SandboxHost, run_id?: string) {
	const metadata: SandboxInfo['metadata'] = {
		[scope_label]: scope.prefix,
	};

	if (run_id !== undefined) metadata[label] = run_id;

	const pages = Remote.list({
		...credentials(host),
		query: { metadata },
	});

	const results: SandboxInfo[] = [];

	while (pages.hasNext) {
		for (const item of await pages.nextItems()) {
			if (
				item.metadata[scope_label] === scope.prefix &&
				item.metadata[label] &&
				item.metadata[workspace_label] &&
				(run_id === undefined || item.metadata[label] === run_id)
			)
				results.push(item);
		}
	}

	return results;
}

async function remove_run(host: SandboxHost, run_id: string) {
	let deleted = false;

	for (const item of await find(host, run_id)) {
		for (let attempt = 1; ; attempt++) {
			try {
				if (await Remote.kill(item.sandboxId, credentials(host)))
					deleted = true;
				break;
			} catch (cause) {
				if (cause instanceof SandboxNotFoundError) break;

				if (attempt >= delete_attempts) throw cause;
			}
		}
	}

	return deleted;
}

type Input = Parameters<SandboxAdapter['open']>[0];

async function start(input: Input) {
	const { host, run_id, workspace_id, settings, on_change } = input;
	const options = { ...credentials(host), timeoutMs: timeout_ms };
	const matches = await find(host, run_id);
	const [prior] = matches;

	if (
		matches.length > 1 ||
		(prior && prior.metadata[workspace_label] !== workspace_id)
	)
		throw new Error(
			'Cannot identify a unique E2B sandbox for this run and workspace.',
		);

	if (prior) {
		const remote = await Remote.connect(prior.sandboxId, options);

		if (prior.state === 'paused') on_change?.('started');

		return remote;
	}

	const template = template_for(
		settings,
		process.env.WERKER_E2B_TEMPLATES,
	);

	const remote = await Remote.create(template, {
		...options,
		...e2b_network(settings),
		secure: true,
		lifecycle: { onTimeout: 'pause', autoResume: true },
		metadata: {
			[scope_label]: scope.prefix,
			[label]: run_id,
			[workspace_label]: workspace_id,
		},
	});

	on_change?.('created');

	try {
		await remote.commands.run('mkdir -p /work && chown user /work', {
			user: 'root',
		});

		return remote;
	} catch (cause) {
		await remote.kill();
		on_change?.('deleted');
		throw cause;
	}
}

async function execute(
	remote: Remote,
	command: string,
): Promise<ShellResult> {
	const result = await remote.commands
		.run(command, { cwd: '/work', user: 'user', timeoutMs: 0 })
		.catch((cause: unknown) => {
			if (cause instanceof CommandExitError) return cause;
			throw cause;
		});

	return {
		stdout: Buffer.from(result.stdout)
			.subarray(0, max_output_bytes)
			.toString(),
		stderr: Buffer.from(result.stderr)
			.subarray(0, max_output_bytes)
			.toString(),
		exit_code: result.exitCode,
	};
}

export const e2b: SandboxAdapter = {
	key_references: false,
	provider_git: false,
	previews: false,
	open(input) {
		const { host, run_id, on_change } = input;
		let ready: Promise<Remote> | undefined;

		function running() {
			ready ??= start(input).catch((cause: unknown) => {
				ready = undefined;
				throw cause;
			});

			return ready;
		}

		async function shell(command: string, signal?: AbortSignal) {
			signal?.throwIfAborted();
			const remote = await until_aborted(running(), signal);

			return until_aborted(execute(remote, command), signal);
		}

		return {
			name: scope.sandbox_name(run_id),
			shell,
			async refresh_grant() {},
			read_file: (path, max_bytes) =>
				read_sandbox_file({ shell }, path, max_bytes),
			async preview() {
				throw new Error('E2B previews are unavailable.');
			},
			async stop() {
				if (!ready) return;
				const remote = await ready;

				if (await Remote.pause(remote.sandboxId, credentials(host)))
					on_change?.('stopped');
				ready = undefined;
			},
			async destroy() {
				await ready?.catch(() => {});
				ready = undefined;

				if (await remove_run(host, run_id)) on_change?.('deleted');
			},
		};
	},
	async list(host) {
		const sandboxes = (await find(host)).map(({ metadata }) => {
			const run_id = metadata[label]!;

			return {
				run_id,
				workspace_id: metadata[workspace_label]!,
				name: scope.sandbox_name(run_id),
			};
		});

		return { sandboxes, grants: [] };
	},
	async remove(host, run_id) {
		await remove_run(host, run_id);
	},
	async info(host) {
		await Remote.list({ ...credentials(host), limit: 1 }).nextItems();

		return { cpus: null, memory_mb: null };
	},
};
