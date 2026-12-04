import { read_file_result, read_file_script } from '../files.ts';
import type {
	SandboxAdapter,
	SandboxChange,
	SandboxGrant,
	SandboxSettings,
	ShellResult,
} from '../types.ts';
import {
	docker,
	ensure_gateway,
	gateway_env,
	gateway_name,
	granted_runs,
	must,
	remove_run,
	run_label,
	sandbox_name,
	sandbox_network,
	write_grant,
} from './host.ts';

/** The `docker run` arguments that create a run's sandbox. */
export function create_args(
	run: {
		run_id: string;
		workspace_id: string;
		settings: SandboxSettings;
		grant: SandboxGrant | null;
	},
	/** The gateway's address, or '' with network `none`. */
	gateway_ip: string,
) {
	const { run_id, workspace_id, settings, grant } = run;
	const gateway = settings.network === 'gateway';

	return [
		'run',
		'--detach',
		'--name',
		sandbox_name(run_id),
		'--runtime=runsc',
		'--network',
		gateway ? sandbox_network : 'none',
		'--label',
		`${run_label}=${run_id}`,
		'--label',
		`werker.workspace=${workspace_id}`,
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
	];
}

/**
 * Starts a run's sandbox if the host has it and it is stopped. Says
 * whether the host has it.
 */
async function start_existing(
	host: string | null,
	name: string,
	on_change: ((change: SandboxChange) => void) | undefined,
) {
	const state = await docker(host, [
		'inspect',
		'--format',
		'{{.State.Running}}',
		name,
	]);

	if (state.exit_code !== 0) return false;

	if (state.stdout.trim() !== 'true') {
		await must(host, ['start', name], 'sandbox start');
		on_change?.('started');
	}

	return true;
}

function uploader(
	host: string | null,
	name: string,
	started: () => Promise<void>,
) {
	return async (path: string, content: Buffer) => {
		await started();
		await must(
			host,
			['exec', '-i', name, 'sh', '-c', 'cat > "$1"', 'sh', path],
			'sandbox upload',
			content,
		);
	};
}

/** `Sandbox.preview` here: there is no address to give (`previews`). */
async function no_preview(): Promise<string> {
	throw new Error(
		'Sandboxes on a Docker host have no address a preview can be opened at.',
	);
}

/**
 * Docker with gVisor (`runsc`): each run gets its own container, named
 * after the run so a restarted worker finds it again. With network
 * `none` it has no network; with `gateway` it can reach only the
 * gateway, which forwards to allowed hosts and adds keys by reference.
 */
export const docker_gvisor: SandboxAdapter = {
	key_references: true,
	provider_git: false,
	// A container here has no network, or only the gateway's. Opening
	// one of its ports would mean publishing it on the operator's
	// Docker host, at an address Werker does not know and without a
	// certificate, or passing the site through Werker's own address,
	// where it would share Werker's cookies. Neither is done.
	previews: false,

	open({ host, run_id, workspace_id, settings, grant, on_change }) {
		const base_url = host.base_url;
		const name = sandbox_name(run_id);
		const gateway = settings.network === 'gateway';
		let ready: Promise<void> | undefined;
		let grant_write: Promise<ShellResult> | undefined;
		let destroyed = false;

		const save_grant = async () => {
			if (!gateway || !grant || destroyed) return;
			grant_write = write_grant(base_url, run_id, grant);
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

			if (await start_existing(base_url, name, on_change)) return;

			await must(
				base_url,
				create_args(
					{ run_id, workspace_id, settings, grant },
					gateway_ip,
				),
				'sandbox create',
			);
			on_change?.('created');
		};

		/** The sandbox, created or started on first use. */
		const started = async () => {
			ready ??= ensure().catch((cause: unknown) => {
				ready = undefined;
				throw cause;
			});
			await ready;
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
			upload: uploader(base_url, name, started),
			async shell(command, signal) {
				await started();

				return docker(base_url, ['exec', name, 'sh', '-c', command], {
					signal,
				});
			},
			async read_file(path, max_bytes) {
				await started();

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
			preview: no_preview,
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
				`{{.Label "${run_label}"}} {{.Label "werker.workspace"}}`,
			],
			'sandbox list',
		);

		const sandboxes = containers.stdout
			.split('\n')
			.map((line) => line.trim().split(' '))
			.flatMap(([run_id, workspace_id]) =>
				run_id && workspace_id
					? [{ run_id, workspace_id, name: sandbox_name(run_id) }]
					: [],
			);

		const grants = await granted_runs(base_url);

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
