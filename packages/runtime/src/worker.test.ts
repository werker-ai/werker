import type { Context } from '@earendil-works/chord';
import { Harness } from '@earendil-works/pi-durable';
import {
	bind_capabilities,
	type SandboxAdapter,
} from '@werkerai/connections';
import type { Db, RunForExecution } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { factory_model_connection } from './factory-model.ts';
import { next_pause, start_worker, task_input } from './worker.ts';
import {
	asked_details,
	creation_prompt,
	needed_setup,
	prompt_for,
} from './workflow.ts';

const adapter = vi.hoisted(() => ({
	key_references: true,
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

vi.mock('./factory-model.ts', () => ({
	factory_model_connection: vi.fn(async () => 'connection'),
}));

vi.mock('./model-check.ts', () => ({
	start_model_checks: vi.fn(async () => () => {}),
}));

test('two consecutive pauses retain the first answer in the resumed prompt', async () => {
	const first = next_pause(null, 0, 'Which site?', []);

	const second = next_pause(
		{ ...first, answer: 'Example' },
		0,
		'Which page?',
		[],
	);

	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
		run_id,
	);

	if (!run) throw new Error('Missing test run');

	const input = task_input(
		{ ...run, pause: { ...second, answer: 'About' }, resumes: 2 },
		2,
	);

	expect(input.resume?.history).toEqual([
		{ needs: 'Which site?', answer: 'Example' },
	]);

	const prompt = prompt_for(
		run.workflow!.steps[0]!,
		[],
		input.resume,
	);

	expect(prompt).toContain('Which site?');
	expect(prompt).toContain('Example');
	expect(prompt).toContain('Which page?');
	expect(prompt).toContain('About');
});

test('a run whose creation asked for details resumes creation with the answers', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
		run_id,
	);

	if (!run) throw new Error('Missing test run');

	const pause = next_pause(null, -1, 'Sites: Which sites?', []);

	const input = task_input(
		{
			...run,
			instructions: 'Check my competitors each morning.',
			workflow: null,
			generate: true,
			pause: { ...pause, answer: 'Sites: a.com, b.com' },
			resumes: 1,
		},
		1,
	);

	expect(input.steps).toBeUndefined();
	expect(input.segment).toBe(1);

	const prompt = creation_prompt(
		input.description ?? '',
		input.asked,
	);

	expect(prompt).toContain('Check my competitors each morning.');
	expect(prompt).toContain('Sites: Which sites?');
	expect(prompt).toContain('Sites: a.com, b.com');
	expect(creation_prompt('Write a haiku.')).toBe('Write a haiku.');
});

test('the details asked for are read from the newest request_details result', () => {
	const result = (label: string, is_error = false) => ({
		id: label,
		conversationId: 'c',
		kind: 'pi.tool',
		model: [
			{
				role: 'toolResult',
				toolCallId: label,
				toolName: 'request_details',
				content: [],
				isError: is_error,
				timestamp: 0,
				details: {
					questions: [{ label, question: 'Which?', example: null }],
				},
			},
		],
	});

	expect(asked_details([])).toBeUndefined();
	expect(
		asked_details([
			result('First'),
			result('Second'),
			result('Refused', true),
		]),
	).toEqual([{ label: 'Second', question: 'Which?', example: null }]);
});

test('a run whose creation stopped for setup plans again when continued', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
		run_id,
	);

	if (!run) throw new Error('Missing test run');

	const lacking = {
		ability: 'web' as const,
		hosts: ['example.com'],
		connection: null,
		service: null,
		ready: false,
		missing: 'sandbox' as const,
	};

	const input = task_input(
		{
			...run,
			instructions: 'Read example.com.',
			workflow: null,
			generate: true,
			pause: {
				index: -1,
				needs: 'Not created yet.',
				outputs: [],
				setup: [lacking],
				answer: 'Set up. Check again.',
			},
			resumes: 1,
		},
		1,
	);

	expect(input.asked?.setup).toBe(true);

	const prompt = creation_prompt(
		input.description ?? '',
		input.asked,
	);

	expect(prompt).toContain('Read example.com.');
	expect(prompt).toContain('was not set up');
	expect(prompt).not.toContain('They answered');

	const result = (setup: object[]) => ({
		model: [
			{
				role: 'toolResult',
				toolCallId: 'call',
				toolName: 'define_workflow',
				content: [],
				isError: false,
				timestamp: 0,
				details: { setup },
			},
		],
	});

	expect(needed_setup([])).toBeUndefined();
	expect(
		needed_setup([result([{ ...lacking, missing: 'sandbox' }])]),
	).toEqual([lacking]);
});

test('pause history is bounded and does not cross steps', () => {
	let pause = next_pause(null, 0, 'Question', []);

	for (let i = 0; i < 12; i++) {
		pause = next_pause(
			{ ...pause, answer: `${i}`.repeat(5000) },
			0,
			`Question ${i}`,
			[],
		);
	}

	expect(pause.history).toHaveLength(10);
	expect(pause.history?.[0]?.answer).toHaveLength(4000);
	expect(
		next_pause({ ...pause, answer: 'Done' }, 1, 'Next step?', [])
			.history,
	).toBeUndefined();
});

test('legacy pause without history resumes normally', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
		run_id,
	);

	if (!run) throw new Error('Missing test run');

	const input = task_input(
		{
			...run,
			pause: {
				index: 0,
				needs: 'Question?',
				answer: 'Answer',
				outputs: [],
			},
			resumes: 1,
		},
		1,
	);

	expect(
		prompt_for(run.workflow!.steps[0]!, [], input.resume),
	).toContain('The answer: Answer');
});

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
	refresh_grant: vi.fn(async () => {}),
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
	vi.mocked(db_api.claim_next_run).mockReset();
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
		factory_run: false,
		pause: null,
		resumes: 0,
		time_zone: null,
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
		default_tenant_run_limit: null,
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

test('a revoked factory model fails visibly before execution', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
		run_id,
	);

	vi.mocked(db_api.get_run_for_execution).mockResolvedValue({
		...run!,
		factory_run: true,
	});
	vi.mocked(factory_model_connection).mockRejectedValueOnce(
		new Error('The specialist model is not allowed in this tenant.'),
	);
	worker = await start_worker(db, {
		runs_dir: '/tmp/werker-lifecycle-unit',
		master_key: Buffer.alloc(32),
		concurrency: 1,
	});
	await vi.waitFor(() =>
		expect(db_api.finish_run).toHaveBeenCalled(),
	);
	expect(factory_model_connection).toHaveBeenCalledWith(
		db,
		'tenant',
		'model',
		'connection',
	);
	expect(db_api.finish_run).toHaveBeenCalledWith(
		db,
		'tenant',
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
			'tenant',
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

test('a second pause persists the prior answered question', async () => {
	const run = await db_api.get_run_for_execution(
		db,
		'tenant',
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
		'tenant',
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
		sandboxes: [{ run_id, tenant_id: 'tenant', name: 'fixture' }],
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
			{ base_url: 'ssh://fixture', key: null },
			run_id,
		),
	);
});
