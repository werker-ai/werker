import * as db_api from '@werkerai/db';
import { schedule_problems } from '@werkerai/rules';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Database } from './database.ts';
import * as runs from './runs/runs.ts';
import {
	run_due_schedules,
	save_schedule,
	type ScheduleInput,
} from './schedules.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	claim_due_schedule: vi.fn(),
	record_audit_event: vi.fn(),
	record_schedule_run: vi.fn(),
	save_schedule: vi.fn(),
}));

vi.mock('./runs/runs.ts', async (original) => ({
	...(await original<typeof import('./runs/runs.ts')>()),
	queue_run: vi.fn(),
}));

vi.mock('./connections/connections.ts', () => ({
	run_model_connection: vi.fn(async () => 'connection'),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as Database;
const workspace_id = '00000000-0000-4000-8000-00000000000a';
const workflow_id = '00000000-0000-4000-8000-000000000003';

const schedule: ScheduleInput = {
	model_id: 'model',
	every: 'day',
	minute: 30,
	hour: 9,
	weekday: 1,
	time_zone: 'Europe/London',
	enabled: true,
};

const due = (id: string, target: Partial<db_api.DueSchedule>) => ({
	schedule_id: id,
	schedule_workspace_id: workspace_id,
	schedule_workflow_id: null,
	schedule_agent_id: null,
	schedule_model_id: 'model',
	...target,
});

beforeEach(() => {
	vi.clearAllMocks();
});

test('a valid schedule has no problems', () => {
	expect(schedule_problems(schedule)).toEqual([]);
});

test('says what is wrong with a schedule', () => {
	expect(
		schedule_problems({
			...schedule,
			minute: 60,
			hour: -1,
			time_zone: 'Mars/Olympus',
		}),
	).toEqual([
		'The minute must be from 0 to 59.',
		'The hour must be from 0 to 23.',
		'Unknown time zone Mars/Olympus.',
	]);
});

test('an invalid schedule is not saved', async () => {
	await expect(
		save_schedule(
			db,
			workspace_id,
			{ workflow_id },
			{ ...schedule, weekday: 9 },
		),
	).rejects.toThrow('Choose a day of the week.');
	expect(db_api.save_schedule).not.toHaveBeenCalled();
});

test('queues a run for each due schedule, then stops', async () => {
	vi.mocked(db_api.claim_due_schedule)
		.mockResolvedValueOnce(
			due('one', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(due('two', { schedule_agent_id: 'agent' }))
		.mockResolvedValueOnce(null);
	vi.mocked(runs.queue_run)
		.mockResolvedValueOnce('run-one')
		.mockResolvedValueOnce('run-two');
	await expect(run_due_schedules(db)).resolves.toBe(2);
	expect(runs.queue_run).toHaveBeenNthCalledWith(
		1,
		db,
		workspace_id,
		{
			model_id: 'model',
			workflow_id,
		},
	);
	expect(runs.queue_run).toHaveBeenNthCalledWith(
		2,
		db,
		workspace_id,
		{
			model_id: 'model',
			agent_id: 'agent',
		},
	);
	expect(db_api.record_schedule_run).toHaveBeenCalledWith(
		db,
		workspace_id,
		'two',
		{ run_id: 'run-two' },
	);
});

test('a run a schedule queues is in the audit log, from Werker', async () => {
	vi.mocked(db_api.claim_due_schedule)
		.mockResolvedValueOnce(
			due('schedule-one', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(null);
	vi.mocked(runs.queue_run).mockResolvedValueOnce('run-one-id');
	await run_due_schedules(db);
	expect(db_api.record_audit_event).toHaveBeenCalledWith(
		db,
		workspace_id,
		expect.objectContaining({
			action: 'run.queued',
			source: 'system',
			entities: [
				expect.objectContaining({
					type: 'run',
					id: 'run-one-id',
					role: 'primary',
				}),
				expect.objectContaining({
					type: 'schedule',
					id: 'schedule-one',
				}),
				expect.objectContaining({
					type: 'workflow',
					id: workflow_id,
				}),
			],
			data: expect.objectContaining({
				from: 'schedule',
				schedule_id: 'schedule-one',
			}),
		}),
	);
});

test('an audit failure leaves the queued run on its schedule', async () => {
	vi.mocked(db_api.claim_due_schedule)
		.mockResolvedValueOnce(
			due('one', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(null);
	vi.mocked(runs.queue_run).mockResolvedValueOnce('run-one');
	vi.mocked(db_api.record_audit_event).mockRejectedValueOnce(
		new Error('audit unavailable'),
	);
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});

	await expect(run_due_schedules(db)).resolves.toBe(1);
	expect(db_api.record_schedule_run).toHaveBeenCalledExactlyOnceWith(
		db,
		workspace_id,
		'one',
		{ run_id: 'run-one' },
	);
	expect(log).toHaveBeenCalledOnce();
	log.mockRestore();
});

test('a schedule whose last run cannot be recorded does not stop the rest', async () => {
	vi.mocked(db_api.claim_due_schedule)
		.mockResolvedValueOnce(
			due('one', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(
			due('two', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(null);
	vi.mocked(runs.queue_run)
		.mockResolvedValueOnce('run-one')
		.mockResolvedValueOnce('run-two');
	vi.mocked(db_api.record_schedule_run).mockRejectedValueOnce(
		new Error('database unavailable'),
	);
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});

	await expect(run_due_schedules(db)).resolves.toBe(2);
	expect(db_api.record_schedule_run).toHaveBeenLastCalledWith(
		db,
		workspace_id,
		'two',
		{ run_id: 'run-two' },
	);
	// Both queued runs are still in the audit log.
	expect(db_api.record_audit_event).toHaveBeenCalledTimes(2);
	expect(log).toHaveBeenCalledOnce();
	log.mockRestore();
});

test('a run that cannot be queued is recorded and the rest still run', async () => {
	vi.mocked(db_api.claim_due_schedule)
		.mockResolvedValueOnce(
			due('one', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(
			due('two', { schedule_workflow_id: workflow_id }),
		)
		.mockResolvedValueOnce(null);
	vi.mocked(runs.queue_run)
		.mockRejectedValueOnce(
			new TypeError('The workflow has no steps.'),
		)
		.mockResolvedValueOnce('run-two');
	await expect(run_due_schedules(db)).resolves.toBe(1);
	expect(db_api.record_schedule_run).toHaveBeenCalledWith(
		db,
		workspace_id,
		'one',
		{ error: 'The workflow has no steps.' },
	);
	// Only the run that was queued is in the audit log.
	expect(db_api.record_audit_event).toHaveBeenCalledTimes(1);
});
