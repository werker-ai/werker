import { execFile } from 'node:child_process';

/** Operator-set limits and image for every sandbox. */
export type SandboxSettings = {
	image: string;
	memory_mb: number | null;
	cpus: number | null;
	pids_limit: number | null;
};

export type ShellResult = {
	stdout: string;
	stderr: string;
	exit_code: number;
};

/** One run's sandbox: created on first use, reused after a restart. */
export type Sandbox = {
	readonly name: string;
	shell(command: string, signal?: AbortSignal): Promise<ShellResult>;
	/** Deletes the sandbox, whether or not this process created it. */
	destroy(): Promise<void>;
};

export type SandboxAdapter = (input: {
	/** The connection's base URL: where the sandboxes run. */
	base_url: string | null;
	run_id: string;
	settings: SandboxSettings;
}) => Sandbox;

const max_output_bytes = 16 * 1024 * 1024;

/**
 * Runs the Docker CLI against `host` (for example `ssh://user@box`).
 * The child gets only what it needs to reach Docker over SSH, not the
 * worker's environment.
 */
function docker(
	host: string | null,
	args: readonly string[],
	signal?: AbortSignal,
) {
	const env: Record<string, string> = {};
	for (const key of ['PATH', 'HOME', 'SSH_AUTH_SOCK']) {
		const value = process.env[key];
		if (value) env[key] = value;
	}
	if (host) env.DOCKER_HOST = host;
	return new Promise<ShellResult>((resolve, reject) => {
		execFile(
			'docker',
			args,
			{ env, maxBuffer: max_output_bytes, signal },
			(failure, stdout, stderr) => {
				if (failure && typeof failure.code !== 'number') {
					reject(failure);
					return;
				}
				resolve({
					stdout,
					stderr,
					exit_code: failure ? Number(failure.code) : 0,
				});
			},
		);
	});
}

/**
 * Docker with gVisor (`runsc`): each run gets its own container with no
 * network, named after the run so a restarted worker finds it again.
 */
export const docker_gvisor: SandboxAdapter = ({
	base_url,
	run_id,
	settings,
}) => {
	const name = `werker-run-${run_id}`;
	let ready: Promise<void> | undefined;

	const ensure = async () => {
		const state = await docker(base_url, [
			'inspect',
			'--format',
			'{{.State.Running}}',
			name,
		]);
		if (state.exit_code === 0) {
			if (state.stdout.trim() !== 'true') {
				const started = await docker(base_url, ['start', name]);
				if (started.exit_code !== 0) {
					throw new Error(
						`sandbox start failed: ${started.stderr.trim()}`,
					);
				}
			}
			return;
		}
		const created = await docker(base_url, [
			'run',
			'--detach',
			'--name',
			name,
			'--runtime=runsc',
			'--network',
			'none',
			'--label',
			`werker.run=${run_id}`,
			'--workdir',
			'/work',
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
		]);
		if (created.exit_code !== 0) {
			throw new Error(
				`sandbox create failed: ${created.stderr.trim()}`,
			);
		}
	};

	return {
		name,
		async shell(command, signal) {
			ready ??= ensure().catch((failure: unknown) => {
				ready = undefined;
				throw failure;
			});
			await ready;
			return docker(
				base_url,
				['exec', '--interactive=false', name, 'sh', '-c', command],
				signal,
			);
		},
		async destroy() {
			await docker(base_url, ['rm', '--force', name]);
		},
	};
};

/** Sandbox adapters by connection adapter name. */
export const sandbox_adapters: Readonly<
	Record<string, SandboxAdapter>
> = {
	'docker-gvisor': docker_gvisor,
};
