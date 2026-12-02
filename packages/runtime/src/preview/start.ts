import {
	list_project_files,
	read_project_file,
	write_sandbox_file,
	type ProjectLocation,
	type Sandbox,
} from '@werkerai/connections';
import {
	end_project_preview,
	list_sandbox_images,
	project_version_run,
	read_instance_settings,
	record_audit_event,
	record_project_preview_running,
	report_project_preview,
	run_sandbox_image,
	type ClaimedPreview,
	type Db,
} from '@werkerai/db';
import {
	docker_cloud_size,
	preview_lifetime_ms,
	type InstanceSettingsView,
	type PreviewPlan,
} from '@werkerai/domain';
import { run_image } from '@werkerai/rules';
import { unpack_version } from '../project/project.ts';
import {
	sandbox_target,
	type SandboxTarget,
} from '../sandbox/host.ts';
import { preview_sandbox_changed } from './audit.ts';
import { PreviewFailure } from './failure.ts';
import { choose_ports, start_proxy } from './launch-proxy.ts';
import {
	plan_preview,
	preview_source_files,
	type PreviewSources,
} from './plan.ts';
import { without_proxy, type PreviewPorts } from './proxy.ts';
import {
	install_command,
	launch_command,
	preview_paths,
	start_script,
	tail_command,
	wait_command,
	wait_outcome,
} from './scripts.ts';

/** What starting a preview needs of the worker. */
export type PreviewWorker = {
	db: Db;
	/** The install's master key, to open the sandbox provider's key. */
	master_key: Buffer;
	/** Directory every project's files and history are kept under. */
	projects_dir: string;
};

/** The longest an install may take. */
export const install_timeout_ms = 10 * 60_000;

/** The longest a started project may take to listen on its port. */
export const ready_timeout_seconds = 180;

/** How often a worker reports that it is still starting a preview. */
const report_ms = 20_000;

/** How long the worker tries the preview's address before giving up on it. */
const reach_timeout_ms = 30_000;

/** The largest file read to decide how a project is started. */
const max_source_bytes = 256 * 1024;

const reason = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/** What the version holds that says how it is started. */
async function read_sources(
	at: ProjectLocation,
	version: string,
): Promise<PreviewSources> {
	const files = await list_project_files(at, version);

	const text = async (path: string) =>
		(
			await read_project_file(at, version, path, max_source_bytes)
		)?.toString() ?? null;

	return {
		paths: files.map((file) => file.path),
		preview_file: await text(preview_source_files.preview_file),
		package_json: await text(preview_source_files.package_json),
		requirements: await text(preview_source_files.requirements),
	};
}

/**
 * The image a preview starts from: the one the run that saved the
 * version worked in, while it is still listed, else the default.
 */
async function preview_image(
	db: Db,
	claimed: ClaimedPreview,
	default_image: string,
) {
	const run_id = await project_version_run(
		db,
		claimed.workspace_id,
		claimed.project_id,
		claimed.commit_id,
	);

	const picked = run_id
		? await run_sandbox_image(db, claimed.workspace_id, run_id)
		: null;

	return run_image(
		picked,
		await list_sandbox_images(db),
		default_image,
	).image;
}

/**
 * A preview's own sandbox, created on its first command. It is
 * labelled with the preview's ID where a run's sandbox has its run's,
 * and is given no keys: no grant, so no connection keys and no Git.
 * Its network is the instance's setting, as for a run.
 */
function open_sandbox(
	worker: PreviewWorker,
	claimed: ClaimedPreview,
	target: SandboxTarget,
	settings: InstanceSettingsView,
	image: string,
) {
	const limits = {
		cpus: settings.sandbox_cpus,
		memory_mb: settings.sandbox_memory_mb,
	};

	const size =
		settings.sandbox_adapter === 'docker-cloud'
			? docker_cloud_size(limits)
			: limits;

	const facts = {
		adapter: settings.sandbox_adapter,
		image,
		cpus: size.cpus,
		memory_mb: size.memory_mb,
		network: settings.sandbox_network,
	};

	// A change can be reported before `open` has returned the sandbox.
	let opened: Sandbox | null = null;

	opened = target.adapter.open({
		host: target.host,
		run_id: claimed.id,
		workspace_id: claimed.workspace_id,
		settings: {
			image,
			...limits,
			pids_limit: settings.sandbox_pids_limit,
			network: settings.sandbox_network,
			allowed_hosts: settings.sandbox_allowed_hosts,
		},
		grant: null,
		on_change: (change) =>
			void record_audit_event(
				worker.db,
				claimed.workspace_id,
				preview_sandbox_changed(change, claimed, {
					sandbox: opened?.name ?? claimed.id,
					facts,
				}),
			),
	});

	return opened;
}

/** Runs the plan's install in /work; throws with its last lines when it fails. */
async function install(
	sandbox: Sandbox,
	plan: PreviewPlan,
	signal: AbortSignal,
) {
	if (!plan.install) return;

	await write_sandbox_file(
		sandbox,
		preview_paths.install_script,
		Buffer.from(`${plan.install}\n`),
	);

	const too_long = AbortSignal.timeout(install_timeout_ms);

	const ran = await sandbox
		.shell(install_command, AbortSignal.any([signal, too_long]))
		.catch((cause: unknown) => {
			if (!too_long.aborted || signal.aborted) throw cause;

			throw new PreviewFailure(
				`Installing took longer than ${install_timeout_ms / 60_000} minutes: “${plan.install}”.`,
			);
		});

	if (ran.exit_code === 0) return;

	const printed = await sandbox.shell(
		tail_command(preview_paths.install_log),
	);

	throw new PreviewFailure(
		`Installing failed: “${plan.install}” exited ${ran.exit_code}.`,
		printed.stdout,
	);
}

/**
 * Starts the project and waits until it listens on its port; throws
 * with its last lines when it ends first or never listens.
 */
async function launch(
	sandbox: Sandbox,
	plan: PreviewPlan,
	url: string,
	signal: AbortSignal,
) {
	await write_sandbox_file(
		sandbox,
		preview_paths.start_script,
		Buffer.from(start_script(plan, new URL(url).hostname)),
	);

	const started = await sandbox.shell(launch_command, signal);

	if (started.exit_code !== 0)
		throw new PreviewFailure(
			'The project could not be started.',
			started.stderr || started.stdout,
		);

	const waited = await sandbox.shell(
		wait_command(plan.port, ready_timeout_seconds),
		signal,
	);

	const outcome = wait_outcome(waited.stdout);

	if (outcome === 'ready') return;

	const printed = await sandbox.shell(
		tail_command(preview_paths.start_log),
	);

	throw new PreviewFailure(
		outcome === 'exited'
			? `The project stopped before anything listened on port ${plan.port}.`
			: `Nothing listened on port ${plan.port} within ${ready_timeout_seconds} seconds of starting the project.`,
		printed.stdout,
	);
}

/** The provider's address for the published port. */
function preview_address(sandbox: Sandbox, ports: PreviewPorts) {
	return sandbox.preview(
		ports.published,
		Math.ceil(preview_lifetime_ms / 1000) + 300,
	);
}

/**
 * Waits until the provider's address answers from outside. The worker
 * sends it a plain request with no cookie and no key. Throws when
 * nothing answers there.
 */
async function reachable_address(
	url: string,
	plan: PreviewPlan,
	signal: AbortSignal,
	request: typeof fetch,
) {
	const until = Date.now() + reach_timeout_ms;

	for (;;) {
		signal.throwIfAborted();

		const status = await request(url, {
			redirect: 'manual',
			signal: AbortSignal.timeout(10_000),
		}).then(
			(reply) => reply.status,
			() => 0,
		);

		// The provider answers 502 to 504 itself while it cannot reach
		// the port; anything else came from the project.
		if (status > 0 && (status < 502 || status > 504)) return url;

		if (Date.now() > until)
			throw new PreviewFailure(
				`The project listens on port ${plan.port} in its sandbox, but nothing answered at the sandbox provider’s address for it. It must listen on 0.0.0.0, not only on localhost.`,
			);

		await new Promise((done) => setTimeout(done, 1500));
	}
}

/** The settings and provider a preview can start on; throws when it cannot. */
async function preview_target(worker: PreviewWorker) {
	const settings = await read_instance_settings(worker.db);

	if (!settings.sandbox_host)
		throw new PreviewFailure('This instance has no sandboxes.');

	const target = await sandbox_target(
		worker.db,
		settings,
		worker.master_key,
	);

	if (!target.adapter.previews)
		throw new PreviewFailure(
			'Sandboxes on this instance run on a Docker host, which has no address a preview can be opened at.',
		);

	return { settings, target };
}

/**
 * Starts one claimed preview: reads how the version is started,
 * starts a sandbox with the version in /work, installs, starts the
 * project and records its address. Each stage is recorded as it
 * begins. A failure is recorded with what was printed, and the
 * sandbox is deleted. When the preview is stopped or runs out of time
 * meanwhile (`signal`, or a report that is refused), the sandbox is
 * deleted and nothing more is recorded: whoever ended it recorded
 * that.
 */
export async function start_preview(
	worker: PreviewWorker,
	claimed: ClaimedPreview,
	signal: AbortSignal,
	request: typeof fetch = fetch,
) {
	const { db } = worker;
	const { id, workspace_id } = claimed;
	const given_up = new AbortController();
	const stop = AbortSignal.any([signal, given_up.signal]);
	let sandbox: Sandbox | undefined;

	/** Records progress; gives up when the preview is no longer wanted. */
	const report = async (
		progress?: Parameters<typeof report_project_preview>[3],
	) => {
		if (await report_project_preview(db, workspace_id, id, progress))
			return;

		given_up.abort(new Error('The preview was ended.'));
		stop.throwIfAborted();
	};

	const beat = setInterval(
		() => void report().catch(() => {}),
		report_ms,
	);

	try {
		const { settings, target } = await preview_target(worker);

		const at = {
			dir: worker.projects_dir,
			workspace_id,
			project_id: claimed.project_id,
		};

		const planned = plan_preview(
			await read_sources(at, claimed.commit_id),
		);

		if ('problem' in planned)
			throw new PreviewFailure(planned.problem);

		const { plan } = planned;

		await report({ plan });
		sandbox = open_sandbox(
			worker,
			claimed,
			target,
			settings,
			await preview_image(db, claimed, settings.sandbox_image),
		);
		await unpack_version(sandbox, at, claimed.commit_id);
		await report({
			sandbox: sandbox.name,
			status: plan.install ? 'installing' : 'starting',
		});
		await install(sandbox, plan, stop);

		if (plan.install) await report({ status: 'starting' });

		const ports = await choose_ports(sandbox, plan);

		if (ports.proxy === null)
			await report({ plan: without_proxy(plan) });
		// Asked for before the project starts, so it can be told the
		// host name it will be reached at.
		const address = await preview_address(sandbox, ports);

		await launch(sandbox, plan, address, stop);
		await start_proxy(sandbox, plan, ports, stop);

		const url = await reachable_address(address, plan, stop, request);

		const running = await record_project_preview_running(
			db,
			workspace_id,
			id,
			{ url, lifetime_ms: preview_lifetime_ms },
		);

		// Ended meanwhile: nobody is to open it.
		if (!running) await sandbox.destroy();
	} catch (cause) {
		// A sandbox that could not be deleted is left to the sweep.
		await sandbox?.destroy().catch(() => {});

		if (stop.aborted) return;

		await end_project_preview(db, workspace_id, id, {
			status: 'failed',
			error: reason(cause),
			output: cause instanceof PreviewFailure ? cause.output : null,
		});
	} finally {
		clearInterval(beat);
	}
}
