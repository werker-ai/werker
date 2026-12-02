import * as db_api from '@werkerai/db';
import type { RunSummary } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Database } from '../database.ts';
import { follow_decisions, follow_runs } from './run-feeds.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	list_runs: vi.fn(),
	list_decisions: vi.fn(),
}));

const workspace_id = '00000000-0000-4000-8000-00000000000a';

const run = (status: RunSummary['status']): RunSummary[] => [
	{
		id: 'run',
		status,
		instructions: 'Task',
		attempts: 1,
		queued_at: '2026-01-01T00:00:00.000Z',
		started_at: null,
		finished_at: null,
		is_workflow: false,
		is_generating: false,
		workflow_id: null,
		workflow_name: null,
		agent_id: null,
		agent_name: null,
		steps_total: 0,
		steps_done: 0,
	},
];

function database() {
	let handler: db_api.NotificationHandler = () => {};
	const unsubscribe = vi.fn();

	const listen = vi.fn(
		async (_channel: string, added: db_api.NotificationHandler) => {
			handler = added;

			return unsubscribe;
		},
	);

	// follow_runs only listens; list_runs is mocked above.
	const unused = (): never => {
		throw new Error('follow_runs does not call this');
	};

	const db: Database = {
		query: unused,
		with_workspace: unused,
		with_user: unused,
		listen,
		close: unused,
	};

	return {
		db,
		listen,
		unsubscribe,
		notify: (payload: string | undefined) => handler(payload),
	};
}

beforeEach(() => {
	vi.clearAllMocks();
});

test('decision feed reads the workspace inbox again after a change', async () => {
	const { db, notify } = database();
	vi.mocked(db_api.list_decisions).mockResolvedValue([]);
	const feed = follow_decisions(db, workspace_id);

	await expect(feed.next()).resolves.toMatchObject({ value: [] });
	expect(db_api.list_decisions).toHaveBeenCalledWith(
		db,
		workspace_id,
	);
	const next = feed.next();
	vi.mocked(db_api.list_decisions).mockResolvedValueOnce([
		{
			...run('needs_input')[0]!,
			model_id: 'model',
			result: null,
			error: null,
			needs: 'Question',
			archived_at: null,
			resumes: 0,
			factory_id: null,
			thread_id: null,
			request: null,
		},
	]);
	notify(workspace_id);
	await expect(next).resolves.toMatchObject({
		value: [{ needs: 'Question' }],
	});
	await feed.return();
});

test('sends the list first, then again when the workspace is notified', async () => {
	const { db, listen, notify } = database();
	vi.mocked(db_api.list_runs)
		.mockResolvedValueOnce(run('queued'))
		.mockResolvedValueOnce(run('running'));
	const feed = follow_runs(db, workspace_id);
	await expect(feed.next()).resolves.toMatchObject({
		value: [{ status: 'queued' }],
	});
	expect(listen).toHaveBeenCalledWith(
		db_api.workspace_runs_channel,
		expect.any(Function),
	);
	const next = feed.next();
	notify(workspace_id);
	await expect(next).resolves.toMatchObject({
		value: [{ status: 'running' }],
	});
	await feed.return();
});

test("ignores another workspace's changes and unchanged lists", async () => {
	vi.useFakeTimers();

	try {
		const { db, notify, unsubscribe } = database();
		vi.mocked(db_api.list_runs).mockResolvedValue(run('queued'));

		const feed = follow_runs(db, workspace_id, {
			fallback_ms: 60_000,
		});

		await feed.next();
		const sent = vi.fn();
		void feed.next().then(sent);

		notify('00000000-0000-4000-8000-00000000000b');
		await vi.advanceTimersByTimeAsync(1_000);
		expect(db_api.list_runs).toHaveBeenCalledOnce();

		// Read again, but the same list is not sent twice.
		notify(workspace_id);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(db_api.list_runs).toHaveBeenCalledTimes(2);
		expect(sent).not.toHaveBeenCalled();

		// After a reconnect anything may have changed.
		vi.mocked(db_api.list_runs).mockResolvedValue(run('done'));
		notify(undefined);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(sent).toHaveBeenCalledWith({
			done: false,
			value: run('done'),
		});
		await feed.return();
		expect(unsubscribe).toHaveBeenCalledOnce();
	} finally {
		vi.useRealTimers();
	}
});
