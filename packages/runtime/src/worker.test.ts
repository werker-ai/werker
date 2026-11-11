import type { Context } from '@earendil-works/chord';
import { Harness } from '@earendil-works/pi-durable';
import type { SandboxAdapter } from '@werkerai/connections';
import type { Db, RunForExecution } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { start_worker } from './worker.ts';

const adapter = vi.hoisted(() => ({
	open: vi.fn<SandboxAdapter['open']>(),
	list: vi.fn<SandboxAdapter['list']>(),
	remove: vi.fn<SandboxAdapter['remove']>(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	claim_next_run: vi.fn(),
	get_run_for_execution: vi.fn(),
	insert_run_event: vi.fn(),
	list_capability_bindings: vi.fn(),
	read_instance_settings: vi.fn(),
	renew_run_lease: vi.fn(),
	run_is_live: vi.fn(),
	finish_run: vi.fn(),
	pause_run: vi.fn(),
}));

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	open_secret: vi.fn(() => 'fixture-key'),
	bind_capabilities: vi.fn(async () => []),
	models_for: vi.fn(),
	sandbox_adapters: { 'docker-gvisor': adapter },
}));

vi.mock('@earendil-works/pi-durable/storage/sqlite/node', () => ({
	openNodeSqliteStorage: vi.fn(async () => ({})),
}));

vi.mock('./model-check.ts', () => ({
	start_model_checks: vi.fn(async () => () => {}),
}));

const run_id = '00000000-0000-4000-8000-000000000001';

const handlers = new Map<
	string,
	Set<(payload: string | undefined) => void>
>();

// The worker only listens; every query goes through the mocked db.
const unused = (): never => {
	throw new Error('the worker does not call this');
};

const db: Db = {
	query: unused,
	with_tenant: unused,
	with_user: unused,
	close: unused,
	async listen(
		channel: string,
		handler: (payload: string | undefined) => void,
	) {
		const set = handlers.get(channel) ?? new Set();
		set.add(handler);
		handlers.set(channel, set);

		return () => {
			set.delete(handler);
		};
	},
};

const sandbox = {
	name: 'fixture',
	shell: vi.fn(),
	read_file: vi.fn(),
	stop: vi.fn(async () => {}),
	destroy: vi.fn(async () => {}),
};

const watch = {
	value: { entries: [] },
	start: vi.fn(),
	stop: vi.fn(async () => {}),
};

const root = {
	watch: vi.fn(async () => watch),
	commit: vi.fn(async () => 'task'),
	abort: vi.fn(async () => {}),
};

const harness = {
	root: vi.fn(async () => root),
	close: vi.fn(async () => {}),
	waitForTask: vi.fn(),
};

let status = 'running';
let worker: Awaited<ReturnType<typeof start_worker>> | undefined;

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	handlers.clear();
	status = 'running';
	vi.spyOn(Harness, 'open').mockResolvedValue(
		// Harness is a third-party class; this stand-in has only the
		// members the worker calls, so it cannot be typed as one.
		// oxlint-disable-next-line anti-slop/no-chained-type-assertions, anti-slop/require-safety-comment-for-type-assertion
		harness as unknown as Harness,
	);
	vi.mocked(db_api.claim_next_run)
		.mockResolvedValueOnce({
			run_id,
			run_tenant_id: 'tenant',
			run_attempts: 1,
		})
		.mockResolvedValue(null);
	vi.mocked(db_api.get_run_for_execution).mockResolvedValue({
		id: run_id,
		agent_id: null,
		connection_id: 'connection',
		model_id: 'model',
		instructions: 'Task',
		workflow: { steps: [{ name: 'Work', instructions: 'Task' }] },
		generate: false,
		pause: null,
		resumes: 0,
		adapter: 'openai',
		base_url: null,
		secret_id: 'secret',
		sealed: 'sealed-fixture',
	} satisfies RunForExecution);
	vi.mocked(db_api.list_capability_bindings).mockResolvedValue([]);
	vi.mocked(db_api.read_instance_settings).mockResolvedValue({
		worker_concurrency: 1,
		default_tenant_run_limit: null,
		sandbox_host: 'ssh://fixture',
		sandbox_image: 'fixture',
		sandbox_memory_mb: null,
		sandbox_cpus: null,
		sandbox_pids_limit: null,
		sandbox_max_running: null,
		sandbox_stop_waiting: true,
		sandbox_network: 'none',
		sandbox_allowed_hosts: [],
		host_check: {
			host: 'ssh://fixture',
			checked_at: new Date().toISOString(),
			cpus: 1,
			memory_mb: 1024,
			error: null,
		},
	});
	vi.mocked(db_api.renew_run_lease).mockImplementation(
		async () => status === 'running',
	);
	vi.mocked(db_api.run_is_live).mockImplementation(
		async () => status !== 'cancelled',
	);
	vi.mocked(adapter.open).mockReturnValue(sandbox);
	vi.mocked(adapter.list).mockResolvedValue({
		sandboxes: [],
		grants: [],
	});
	harness.waitForTask.mockImplementation(
		(_id, context: Context) =>
			new Promise((_resolve, reject) => {
				const signal = context.abortSignal!;
				signal.addEventListener(
					'abort',
					() => reject(signal.reason),
					{ once: true },
				);
			}),
	);
});

afterEach(async () => {
	await worker?.stop();
	worker = undefined;
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function start() {
	worker = await start_worker(db, {
		runs_dir: '/tmp/werker-lifecycle-unit',
		master_key: Buffer.alloc(32),
		concurrency: 1,
	});
	await vi.waitFor(() =>
		expect(harness.waitForTask).toHaveBeenCalled(),
	);
}

function notify_stop() {
	for (const handler of handlers.get(db_api.runs_cancelled_channel) ??
		[])
		handler(run_id);
}

test('stop notifications abort the durable task, close it and destroy the sandbox without completing the run', async () => {
	await start();
	status = 'cancelled';
	notify_stop();
	await vi.waitFor(() => expect(harness.close).toHaveBeenCalled());
	expect(root.abort).toHaveBeenCalledOnce();
	await vi.waitFor(() =>
		expect(sandbox.destroy).toHaveBeenCalledOnce(),
	);
	expect(db_api.finish_run).not.toHaveBeenCalled();
	expect(db_api.pause_run).not.toHaveBeenCalled();
});

test('lease polling also stops execution when a cancellation notification was missed', async () => {
	await start();
	status = 'cancelled';
	await vi.advanceTimersByTimeAsync(10_000);
	expect(root.abort).toHaveBeenCalledOnce();
	expect(harness.close).toHaveBeenCalledOnce();
	expect(sandbox.destroy).toHaveBeenCalledOnce();
	expect(db_api.finish_run).not.toHaveBeenCalled();
});

test("a superseded claim stops locally without aborting the new claim's durable tasks or sandbox", async () => {
	await start();
	vi.mocked(db_api.renew_run_lease).mockResolvedValue(false);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(harness.close).toHaveBeenCalledOnce();
	expect(root.abort).not.toHaveBeenCalled();
	expect(sandbox.destroy).not.toHaveBeenCalled();
	expect(db_api.finish_run).not.toHaveBeenCalled();
});

test('a saved agent completes through the same task and result path as a workflow', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
		run_id,
	);

	vi.mocked(db_api.get_run_for_execution).mockResolvedValue({
		...run!,
		agent_id: 'agent',
	});
	harness.waitForTask.mockResolvedValue({
		state: {
			outcome: {
				status: 'completed',
				result: {
					outputs: [
						{ name: 'Work', summary: 'Finished report', files: [] },
					],
				},
			},
		},
	});
	await start();
	await vi.waitFor(() =>
		expect(db_api.finish_run).toHaveBeenCalled(),
	);
	expect(db_api.finish_run).toHaveBeenCalledWith(
		db,
		'tenant',
		run_id,
		{ status: 'done', result: 'Finished report', error: null },
		1,
	);
	expect(sandbox.destroy).toHaveBeenCalledOnce();
	expect(root.abort).not.toHaveBeenCalled();
});

test('finishing after a superseding claim does not remove its sandbox or overwrite its state', async () => {
	const settled = {
		state: {
			outcome: { status: 'completed', result: { outputs: [] } },
		},
	};

	const task = Promise.withResolvers<typeof settled>();
	harness.waitForTask.mockImplementationOnce(() => task.promise);
	await start();
	vi.mocked(db_api.renew_run_lease).mockResolvedValue(false);
	task.resolve(settled);
	await vi.waitFor(() => expect(harness.close).toHaveBeenCalled());
	expect(root.abort).not.toHaveBeenCalled();
	expect(sandbox.destroy).not.toHaveBeenCalled();
	expect(db_api.finish_run).not.toHaveBeenCalled();
});

test('a failed renewal stops locally and leaves the durable tasks for recovery', async () => {
	await start();
	vi.mocked(db_api.renew_run_lease).mockRejectedValue(
		new Error('Database unavailable'),
	);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(root.abort).not.toHaveBeenCalled();
	expect(harness.close).toHaveBeenCalledOnce();
	expect(sandbox.destroy).not.toHaveBeenCalled();
	expect(db_api.finish_run).not.toHaveBeenCalled();
});

test('a waiting run keeps its sandbox, but a later stop wakes the cleanup sweep', async () => {
	harness.waitForTask.mockResolvedValue({
		state: {
			outcome: {
				status: 'completed',
				result: {
					outputs: [],
					paused: { index: 0, needs: 'Which website?' },
				},
			},
		},
	});
	vi.mocked(db_api.pause_run).mockImplementation(async () => {
		status = 'needs_input';

		// SAFETY: the worker awaits pause_run and ignores what it returns.
		return {} as Awaited<ReturnType<typeof db_api.pause_run>>;
	});
	vi.mocked(adapter.list).mockResolvedValue({
		sandboxes: [{ run_id, tenant_id: 'tenant' }],
		grants: [],
	});
	await start();
	await vi.waitFor(() => expect(harness.close).toHaveBeenCalled());
	expect(db_api.pause_run).toHaveBeenCalledWith(
		db,
		'tenant',
		run_id,
		{ index: 0, needs: 'Which website?', outputs: [] },
		1,
	);
	expect(sandbox.stop).toHaveBeenCalledOnce();
	expect(adapter.remove).not.toHaveBeenCalled();
	status = 'cancelled';
	notify_stop();
	await vi.waitFor(() =>
		expect(adapter.remove).toHaveBeenCalledWith(
			'ssh://fixture',
			run_id,
		),
	);
});
