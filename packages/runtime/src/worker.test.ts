import type { Context } from '@earendil-works/chord/context';
import { Harness } from '@earendil-works/pi-durable';
import {
	bind_capabilities,
	models_for,
	open_secret,
	type SandboxAdapter,
} from '@werkerai/connections';
import type { Db, RunForExecution } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { factory_model_connection } from './factory-model.ts';
import { start_model_checks } from './loops/model-check.ts';
import { run_storage } from './run/durable/storage.ts';
import { start_worker } from './worker.ts';

const adapter = vi.hoisted(() => ({
	key_references: true,
	provider_git: false,
	previews: false,
	open: vi.fn<SandboxAdapter['open']>(),
	list: vi.fn<SandboxAdapter['list']>(),
	remove: vi.fn<SandboxAdapter['remove']>(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	claim_next_run: vi.fn(),
	get_run_for_execution: vi.fn(),
	factory_turn_room: vi.fn(async () => null),
	factory_run_allowed_tools: vi.fn(async () => null),
	insert_run_event: vi.fn(),
	list_capability_bindings: vi.fn(),
	list_service_connections: vi.fn(async () => []),
	// One image, the default, and no plan that picks another; none
	// is due a probe.
	list_sandbox_images: vi.fn(async () => []),
	run_sandbox_image: vi.fn(async () => null),
	claim_sandbox_image_probe: vi.fn(async () => null),
	sandbox_image_probe_running: vi.fn(async () => false),
	// No project previews to start, end or sweep.
	claim_project_preview: vi.fn(async () => null),
	list_live_project_previews: vi.fn(async () => []),
	project_preview_state: vi.fn(async () => undefined),
	read_instance_settings: vi.fn(),
	renew_run_lease: vi.fn(),
	run_is_live: vi.fn(),
	finish_run: vi.fn(),
	pause_run: vi.fn(),
	delete_finished_durable_state: vi.fn(async () => true),
	sweep_finished_durable_state: vi.fn(async () => 0),
}));

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	open_secret: vi.fn(() => 'fixture-key'),
	bind_capabilities: vi.fn(async () => []),
	models_for: vi.fn(),
	sandbox_adapters: { 'docker-gvisor': adapter },
}));

vi.mock('./run/durable/storage.ts', () => ({
	run_storage: vi.fn(async () => ({})),
}));

vi.mock('./factory-model.ts', () => ({
	factory_model_connection: vi.fn(async () => 'connection'),
	usable_model_ids: vi.fn(async () => ['model']),
}));

vi.mock('./loops/model-check.ts', () => ({
	start_model_checks: vi.fn(async () => () => {}),
}));

// Scoring has its own tests (scores/); here it does nothing.
vi.mock('./scores/loop.ts', () => ({
	start_scoring: vi.fn(async () => () => {}),
}));

vi.mock('./scores/queue.ts', () => ({
	queue_scores_after_run: vi.fn(async () => {}),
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
	with_workspace: unused,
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
	refresh_grant: vi.fn(async () => {}),
	name: 'fixture',
	shell: vi.fn(),
	read_file: vi.fn(),
	preview: vi.fn(),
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
	vi.mocked(db_api.claim_next_run).mockReset();
	vi.mocked(db_api.claim_next_run)
		.mockResolvedValueOnce({
			run_id,
			run_workspace_id: 'workspace',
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
		shape: false,
		factory_run: false,
		starter_change: false,
		pause: null,
		resumes: 0,
		time_zone: null,
		picks: null,
		project_id: null,
		adapter: 'openai',
		base_url: null,
		secret_id: 'secret',
		sealed: 'sealed-fixture',
	} satisfies RunForExecution);
	vi.mocked(db_api.factory_run_allowed_tools).mockResolvedValue(null);
	vi.mocked(db_api.list_capability_bindings).mockResolvedValue([]);
	vi.mocked(db_api.list_service_connections).mockResolvedValue([]);
	vi.mocked(db_api.read_instance_settings).mockResolvedValue({
		worker_concurrency: 1,
		default_workspace_run_limit: null,
		sandbox_adapter: 'docker-gvisor',
		sandbox_key_set: false,
		sandbox_host: 'ssh://fixture',
		sandbox_image: 'fixture',
		sandbox_memory_mb: null,
		sandbox_cpus: null,
		sandbox_pids_limit: null,
		sandbox_max_running: null,
		sandbox_stop_waiting: true,
		sandbox_network: 'none',
		sandbox_allowed_hosts: [],
		attachment_count: 5,
		attachment_file_mb: 10,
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
		projects_dir: '/tmp/werker-lifecycle-unit-projects',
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

// The run's code is spread over run/ and sandbox/. A module there that
// imported something by another path would get the real one, not the
// mock above, and the tests below would no longer test it.
test('a run reaches every mocked function through the mocks', async () => {
	harness.waitForTask.mockResolvedValue({
		state: {
			outcome: { status: 'completed', result: { outputs: [] } },
		},
	});
	await start();
	await vi.waitFor(() => expect(harness.close).toHaveBeenCalled());

	for (const mocked of [
		db_api.claim_next_run,
		db_api.get_run_for_execution,
		db_api.factory_turn_room,
		db_api.factory_run_allowed_tools,
		db_api.insert_run_event,
		db_api.list_capability_bindings,
		db_api.list_service_connections,
		db_api.read_instance_settings,
		db_api.renew_run_lease,
		db_api.finish_run,
		open_secret,
		bind_capabilities,
		models_for,
		adapter.open,
		adapter.list,
		run_storage,
		db_api.delete_finished_durable_state,
		start_model_checks,
	])
		expect(mocked).toHaveBeenCalled();

	expect(db_api.insert_run_event).toHaveBeenCalledWith(
		db,
		'workspace',
		run_id,
		'status',
		'claimed (attempt 1)',
		null,
	);
	expect(db_api.insert_run_event).toHaveBeenLastCalledWith(
		db,
		'workspace',
		run_id,
		'status',
		'workflow done',
		null,
	);
	expect(sandbox.destroy).toHaveBeenCalledOnce();
});

test('a revoked factory model fails visibly before execution', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'workspace',
		run_id,
	);

	vi.mocked(db_api.get_run_for_execution).mockResolvedValue({
		...run!,
		factory_run: true,
	});
	vi.mocked(factory_model_connection).mockRejectedValueOnce(
		new Error(
			'The specialist model is not allowed in this workspace.',
		),
	);
	worker = await start_worker(db, {
		projects_dir: '/tmp/werker-lifecycle-unit-projects',
		master_key: Buffer.alloc(32),
		concurrency: 1,
	});
	await vi.waitFor(() =>
		expect(db_api.finish_run).toHaveBeenCalled(),
	);
	expect(factory_model_connection).toHaveBeenCalledWith(
		db,
		'workspace',
		'model',
		'connection',
	);
	expect(db_api.finish_run).toHaveBeenCalledWith(
		db,
		'workspace',
		run_id,
		expect.objectContaining({
			status: 'failed',
			error: expect.stringContaining('not allowed'),
		}),
		1,
	);
	expect(harness.waitForTask).not.toHaveBeenCalled();
});

test('factory preferences deny shell unless explicitly allowed', async () => {
	vi.mocked(db_api.factory_run_allowed_tools).mockResolvedValue([]);
	await start();
	expect(adapter.open).not.toHaveBeenCalled();
});

test('a factory member may use shell when it is available and allowed', async () => {
	vi.mocked(db_api.factory_run_allowed_tools).mockResolvedValue([
		'shell',
	]);
	await start();
	expect(adapter.open).toHaveBeenCalledOnce();
});

test.each([
	{ allowed: ['shell', 'github_git'], expected: true },
	{ allowed: ['shell'], expected: false },
	{ allowed: ['github_git'], expected: false },
	{ allowed: null, expected: true },
])(
	'Git grants require shell and github_git: $allowed',
	async ({ allowed, expected }) => {
		vi.mocked(db_api.factory_run_allowed_tools).mockResolvedValue(
			allowed,
		);
		const settings = await db_api.read_instance_settings(db);
		vi.mocked(db_api.read_instance_settings).mockResolvedValue({
			...settings,
			sandbox_network: 'gateway',
		});
		vi.mocked(db_api.list_service_connections).mockResolvedValue([
			{
				id: 'github',
				adapter: 'github',
				name: 'GitHub',
				base_url: null,
				config: { repositories: ['owner/selected'] },
				secret_id: 'github-secret',
				sealed: 'sealed-fixture',
			},
		]);
		await start();

		const granted = vi.mocked(adapter.open).mock.calls[0]?.[0].grant
			?.connections.github;

		if (expected)
			expect(granted).toMatchObject({
				key: 'fixture-key',
				git: {
					origin: 'https://github.com',
					repositories: ['owner/selected'],
				},
			});
		else expect(granted).toBeUndefined();
		expect(db_api.list_service_connections).toHaveBeenCalledWith(
			db,
			'workspace',
		);
	},
);

test('Git grants refresh on the lease heartbeat and remove disconnected connections', async () => {
	vi.mocked(db_api.factory_run_allowed_tools).mockResolvedValue([
		'shell',
		'github_git',
	]);
	const settings = await db_api.read_instance_settings(db);
	vi.mocked(db_api.read_instance_settings).mockResolvedValue({
		...settings,
		sandbox_network: 'gateway',
	});

	const connection = {
		id: 'github',
		adapter: 'github',
		name: 'GitHub',
		base_url: null,
		config: { repositories: ['owner/selected'] },
		secret_id: 'github-secret',
		sealed: 'sealed-fixture',
	};

	vi.mocked(db_api.list_service_connections).mockResolvedValue([
		connection,
	]);
	await start();
	vi.mocked(db_api.list_service_connections).mockResolvedValue([
		{ ...connection, config: { repositories: ['owner/changed'] } },
	]);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(sandbox.refresh_grant).toHaveBeenLastCalledWith(
		expect.objectContaining({
			connections: expect.objectContaining({
				github: expect.objectContaining({
					git: {
						origin: 'https://github.com',
						repositories: ['owner/changed'],
						expires_at: expect.any(Number),
					},
				}),
			}),
		}),
	);
	vi.mocked(db_api.list_service_connections).mockResolvedValue([]);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(sandbox.refresh_grant).toHaveBeenLastCalledWith(
		expect.objectContaining({
			connections: {
				connection: expect.objectContaining({ key: 'fixture-key' }),
			},
		}),
	);
});

test.each([
	{ allowed: [], expected: false },
	{ allowed: ['classify'], expected: true },
	{ allowed: null, expected: true },
])(
	'capability bindings respect factory preferences: $allowed',
	async ({ allowed, expected }) => {
		const binding = {
			name: 'classify',
			version: '1',
			connection_id: 'connection',
			adapter: 'openai',
			base_url: null,
			secret_id: null,
			sealed: null,
			model_id: undefined,
		};

		vi.mocked(db_api.factory_run_allowed_tools).mockResolvedValue(
			allowed,
		);
		vi.mocked(db_api.list_capability_bindings).mockResolvedValue([
			binding,
		]);
		await start();
		expect(bind_capabilities).toHaveBeenCalledWith(
			expect.objectContaining({
				bindings: expected ? [binding] : [],
				connections: expected
					? [{ id: 'connection', adapter: 'openai' }]
					: [],
			}),
		);
	},
);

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
	expect(db_api.run_is_live).toHaveBeenCalledWith(
		db,
		'workspace',
		run_id,
	);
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
		'workspace',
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
		'workspace',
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

test('a second pause persists the prior answered question', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'workspace',
		run_id,
	);

	if (!run) throw new Error('Missing test run');
	vi.mocked(db_api.get_run_for_execution).mockResolvedValue({
		...run,
		resumes: 1,
		pause: {
			index: 0,
			needs: 'Which site?',
			answer: 'Example',
			outputs: [],
		},
	});
	harness.waitForTask.mockResolvedValue({
		state: {
			outcome: {
				status: 'completed',
				result: {
					outputs: [],
					paused: { index: 0, needs: 'Which page?' },
				},
			},
		},
	});
	await start();
	await vi.waitFor(() => expect(db_api.pause_run).toHaveBeenCalled());
	expect(db_api.pause_run).toHaveBeenCalledWith(
		db,
		'workspace',
		run_id,
		{
			index: 0,
			needs: 'Which page?',
			outputs: [],
			history: [{ needs: 'Which site?', answer: 'Example' }],
		},
		1,
	);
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
		sandboxes: [
			{ run_id, workspace_id: 'workspace', name: 'fixture' },
		],
		grants: [],
	});
	await start();
	await vi.waitFor(() => expect(harness.close).toHaveBeenCalled());
	expect(db_api.pause_run).toHaveBeenCalledWith(
		db,
		'workspace',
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
			{ base_url: 'ssh://fixture', key: null },
			run_id,
		),
	);
});
