import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Database } from '../database.ts';
import { is_finished } from './reads.ts';
import {
	archive_runs,
	cancel_run,
	queue_run,
	rerun_run,
	restore_run,
} from './runs.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	get_run: vi.fn(),
	get_agent: vi.fn(),
	workflow_snapshot: vi.fn(),
	load_run_workflow: vi.fn(),
	list_connections: vi.fn(),
	insert_run: vi.fn(),
	cancel_run: vi.fn(),
	archive_runs: vi.fn(),
	restore_run: vi.fn(),
	read_picks: vi.fn(),
}));

vi.mock('../connections/connections.ts', () => ({
	run_model_connection: vi.fn(async () => 'connection'),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as Database;
const run_id = '00000000-0000-4000-8000-000000000001';
const agent_id = '00000000-0000-4000-8000-000000000002';
const workflow_id = '00000000-0000-4000-8000-000000000003';

const run = {
	id: run_id,
	model_id: 'model',
	instructions: 'Original description',
	status: 'needs_input' as const,
	attempts: 1,
	queued_at: '',
	started_at: null,
	finished_at: null,
	steps_total: 0,
	steps_done: 0,
	is_workflow: true,
	is_generating: false,
	workflow_id,
	workflow_name: 'Report',
	agent_id: null,
	agent_name: null,
	result: null,
	error: null,
	needs: 'Which website?',
	archived_at: null,
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.get_run).mockResolvedValue(run);
	vi.mocked(db_api.list_connections).mockResolvedValue([
		// SAFETY: only whether a connection exists is read, not its fields.
		{} as Awaited<ReturnType<typeof db_api.list_connections>>[number],
	]);
	vi.mocked(db_api.insert_run).mockResolvedValue('new-run');
});

test('reruns the current saved workflow, not its old description or snapshot', async () => {
	const snapshot = {
		steps: [{ name: 'Updated', instructions: 'The edited task' }],
	};

	vi.mocked(db_api.workflow_snapshot).mockResolvedValue({
		name: 'Report',
		description: 'Edited description',
		snapshot,
	});
	expect(await rerun_run(db, 'workspace', run_id)).toBe('new-run');
	expect(db_api.workflow_snapshot).toHaveBeenCalledWith(
		db,
		'workspace',
		workflow_id,
	);
	expect(db_api.insert_run).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({
			workflow_id,
			model_id: 'model',
			workflow: snapshot,
			generate: false,
		}),
	);
});

test('reruns a saved agent with its edited task and standing instructions', async () => {
	vi.mocked(db_api.get_run).mockResolvedValue({
		...run,
		is_workflow: false,
		workflow_id: null,
		agent_id,
	});
	vi.mocked(db_api.get_agent).mockResolvedValue({
		id: agent_id,
		name: 'Analyst',
		instructions: 'Edited role',
		task: 'Edited task',
		created_at: '',
		updated_at: '',
		equipment: null,
		workflows: [],
		runs: [],
	});
	await rerun_run(db, 'workspace', run_id);
	expect(db_api.insert_run).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({
			agent_id,
			model_id: 'model',
			instructions: 'Edited task',
			generate: false,
			workflow: {
				steps: [
					{
						name: 'Analyst',
						instructions: 'Edited task',
						agent: {
							id: agent_id,
							name: 'Analyst',
							instructions: 'Edited role',
						},
					},
				],
			},
		}),
	);
	expect(db_api.workflow_snapshot).not.toHaveBeenCalled();
});

test('never regenerates a run whose generation has not defined anything', async () => {
	vi.mocked(db_api.get_run).mockResolvedValue({
		...run,
		workflow_id: null,
	});
	vi.mocked(db_api.load_run_workflow).mockResolvedValue(null);
	await expect(rerun_run(db, 'workspace', run_id)).rejects.toThrow(
		'no definition',
	);
	expect(db_api.insert_run).not.toHaveBeenCalled();
});

test('old explicit workflows retain their agent snapshot when repeated', async () => {
	const steps = [
		{
			name: 'Write',
			instructions: 'Task',
			agent: { name: 'Writer', instructions: 'Role' },
		},
	];

	vi.mocked(db_api.get_run).mockResolvedValue({
		...run,
		workflow_id: null,
	});
	vi.mocked(db_api.load_run_workflow).mockResolvedValue({ steps });
	await rerun_run(db, 'workspace', run_id);
	expect(db_api.insert_run).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({ workflow: { steps }, generate: false }),
	);
});

test('rejects inaccessible definitions and ambiguous targets before queuing', async () => {
	vi.mocked(db_api.get_agent).mockResolvedValue(undefined);
	await expect(
		queue_run(db, 'other-workspace', { agent_id, model_id: 'model' }),
	).rejects.toThrow('No such agent');
	await expect(
		queue_run(db, 'workspace', {
			agent_id,
			workflow_id,
			model_id: 'model',
		}),
	).rejects.toThrow('not both');
	expect(db_api.insert_run).not.toHaveBeenCalled();
});

test('cancellation is workspace scoped; stopped runs are terminal', async () => {
	vi.mocked(db_api.cancel_run).mockResolvedValue(true);
	expect(await cancel_run(db, 'workspace', run_id)).toBe(true);
	expect(db_api.cancel_run).toHaveBeenCalledWith(
		db,
		'workspace',
		run_id,
	);
	expect(await cancel_run(db, 'workspace', 'not-an-id')).toBe(false);
	expect(db_api.cancel_run).toHaveBeenCalledTimes(1);
	expect(is_finished('cancelled')).toBe(true);
	expect(is_finished('running')).toBe(false);
});

test('archiving passes on each real run ID once, and none when there are none', async () => {
	vi.mocked(db_api.archive_runs).mockResolvedValue([run_id]);
	expect(
		await archive_runs(db, 'workspace', [
			run_id,
			'not-an-id',
			run_id,
		]),
	).toEqual([run_id]);
	expect(db_api.archive_runs).toHaveBeenCalledWith(db, 'workspace', [
		run_id,
	]);
	expect(await archive_runs(db, 'workspace', ['not-an-id'])).toEqual(
		[],
	);
	expect(db_api.archive_runs).toHaveBeenCalledTimes(1);
});

test('restoring is workspace scoped and ignores what is not a run ID', async () => {
	vi.mocked(db_api.restore_run).mockResolvedValue(true);
	expect(await restore_run(db, 'workspace', run_id)).toBe(true);
	expect(db_api.restore_run).toHaveBeenCalledWith(
		db,
		'workspace',
		run_id,
	);
	expect(await restore_run(db, 'workspace', 'not-an-id')).toBe(false);
	expect(db_api.restore_run).toHaveBeenCalledTimes(1);
});

test('described work is queued with what the person picked, and /now is not shaped', async () => {
	const project_id = '00000000-0000-4000-8000-000000000009';

	vi.mocked(db_api.read_picks).mockResolvedValue({
		connections: [],
		agents: [],
		workflows: [],
		project: { id: project_id, name: 'todo-app', file_count: 2 },
		starter: null,
	});

	await queue_run(db, 'workspace', {
		model_id: 'model',
		describe: 'add tags to @todo-app',
		shape: true,
		picks: { project_id, now: true },
	});
	expect(db_api.insert_run).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({
			generate: true,
			shape: false,
			project_id,
			picks: expect.objectContaining({
				project: { id: project_id, name: 'todo-app' },
				now: true,
			}),
		}),
	);
});

test('described work with nothing picked is shaped as before, with no project', async () => {
	await queue_run(db, 'workspace', {
		model_id: 'model',
		describe: 'count the files',
		shape: true,
	});
	expect(db_api.insert_run).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({
			shape: true,
			picks: null,
			project_id: null,
		}),
	);
	expect(db_api.read_picks).not.toHaveBeenCalled();
});
