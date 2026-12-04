import { until_aborted } from '../abort.ts';
import { check_file_result, check_file_script } from '../files.ts';
import { remove_git_access, run_git_access } from '../git-access.ts';
import type { Sandbox, SandboxAdapter } from '../types.ts';
import { docker_cloud_api, type DockerCloudApi } from './api.ts';
import {
	exec,
	run,
	sandbox_endpoint,
	upload,
	type Endpoint,
} from './exec.ts';
import { docker_git_store } from './git-store.ts';
import { publish_port } from './ports.ts';
import {
	ensure_running,
	listed_runs,
	remove_run,
	sandbox_name,
	stop_sandbox,
} from './sandboxes.ts';
import {
	failure,
	read,
	type DockerCloudRequest,
	type Remote,
} from './wire.ts';

export type { DockerCloudRequest } from './wire.ts';

/**
 * The most of each output stream one command returns. Docker drops
 * output past about 8 MB a command, so each stream stays under half.
 */
export const docker_cloud_output_bytes = 3 * 1024 * 1024;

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

/** Checks a file in the sandbox, then reads it whole from Docker. */
async function read_file(
	send: Endpoint,
	remote: Remote,
	path: string,
	max_bytes: number,
) {
	const checked = await exec(send, remote, [
		'sh',
		'-c',
		check_file_script,
		'sh',
		path,
		String(max_bytes),
	]);

	check_file_result(path, max_bytes, checked);

	const resolved = checked.stdout.trim();

	const response = await send(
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
}

/** The run's GitHub secret at Docker, from its grant. */
const run_git = (
	api: DockerCloudApi,
	{ host, run_id, grant }: Parameters<SandboxAdapter['open']>[0],
) =>
	run_git_access(
		() => docker_git_store(api(host)),
		sandbox_name(run_id),
		grant,
	);

/** One run's sandbox, made or started by its first command. */
function open_sandbox(
	api: DockerCloudApi,
	request: DockerCloudRequest,
	input: Parameters<SandboxAdapter['open']>[0],
): Sandbox {
	const { host, run_id, workspace_id, settings, on_change } = input;
	const name = sandbox_name(run_id);
	const endpoint = sandbox_endpoint(request, () => api(host));
	let ready: Promise<Remote> | undefined;

	const git = run_git(api, input);

	const ensure = async () => {
		const remote = await ensure_running(api(host), {
			run_id,
			workspace_id,
			settings,
			on_change,
			git_access: (await git.ensure())?.name,
		});

		const made = await exec(endpoint.send, remote, [
			'mkdir',
			'-p',
			'/work',
		]);

		if (made.exit_code !== 0) {
			throw new Error(
				`sandbox create failed: /work: ${made.stderr.trim()}`,
			);
		}

		return remote;
	};

	/** The sandbox, created or started on first use. */
	const running = () => {
		ready ??= ensure().catch((cause: Error) => {
			ready = undefined;
			throw cause;
		});

		return ready;
	};

	return {
		name,
		// Docker's proxy adds the run's token only to GitHub requests.
		refresh_grant: (grant) => git.refresh(grant),
		upload: async (path, content) =>
			upload(endpoint.send, await running(), path, content),
		async shell(command, signal) {
			const remote = await until_aborted(running(), signal);

			const cmd = [
				'sh',
				'-c',
				wrapper,
				'sh',
				command,
				String(docker_cloud_output_bytes),
			];

			return run(endpoint.send, remote, { cmd, run_id, signal });
		},
		async read_file(path, max_bytes) {
			return read_file(
				endpoint.send,
				await running(),
				path,
				max_bytes,
			);
		},
		// Docker's address for a published port has no time limit: it
		// goes with the sandbox.
		async preview(port) {
			return publish_port(api(host), await running(), port);
		},
		async stop() {
			// A sandbox never created has nothing to stop.
			if (!ready) return;

			const remote = await ready;
			const call = api(host);

			ready = undefined;
			endpoint.forget();

			if (await stop_sandbox(call, remote.name))
				on_change?.('stopped');
		},
		async destroy() {
			await ready?.catch(() => {});

			if (await remove_run(api(host), run_id)) on_change?.('deleted');
			await git.remove();
		},
	};
}

/**
 * Docker Cloud Sandboxes (hosted): each run gets its own microVM,
 * named after the run so a restarted worker finds it again. Docker
 * stops it after 24 hours at most; a stopped sandbox keeps its files
 * and starts again on its next command.
 *
 * It cannot reach the gateway, so there are no key references:
 * network `gateway` becomes Docker's own allowlist of the same sites,
 * with no keys. Git works through Docker's proxy instead, which adds
 * the run's GitHub App token (`../git-access.ts`).
 *
 * `request` is `fetch`; tests pass their own.
 */
export function docker_cloud_adapter(
	request: DockerCloudRequest = fetch,
): SandboxAdapter {
	const api = docker_cloud_api(request);

	return {
		key_references: false,
		provider_git: true,
		previews: true,

		open: (input) => open_sandbox(api, request, input),

		async list(host) {
			return { sandboxes: await listed_runs(api(host)), grants: [] };
		},

		async remove(host, run_id) {
			await remove_run(api(host), run_id);
			await remove_git_access(
				docker_git_store(api(host)),
				sandbox_name(run_id),
			);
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
