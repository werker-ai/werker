import * as db_api from '@werkerai/db';
import type { Membership, Role } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { send_factory_message } from '../factories/threads.ts';
import { cancel_run, queue_run } from '../runs/runs.ts';
import * as schedule_cases from '../schedules.ts';
import { delete_schedule, get_schedule } from '../schedules.ts';
import * as saved from '../workflows.ts';
import {
	find_operation,
	operate,
	operations,
	type Caller,
	type OperationScope,
} from './index.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	record_audit_event: vi.fn(),
}));

vi.mock('../factories/threads.ts', { spy: true });

vi.mock('../runs/runs.ts', { spy: true });

vi.mock('../schedules.ts', { spy: true });

vi.mock('../workflows.ts', { spy: true });

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const membership = (role: Role): Membership => ({
	workspace_id: 'workspace-a',
	workspace_name: 'One',
	role,
	overrides: [],
});

const scope = (
	role: Role = 'owner',
	from: Partial<Caller> = {},
): OperationScope => ({
	// SAFETY: every use case that would read it is mocked.
	db: {} as OperationScope['db'],
	projects_dir: '/projects',
	caller: {
		user_id: 'user-id',
		email: 'ada@example.test',
		membership: membership(role),
		client: 'app',
		...from,
	},
});

const key = (can_write: boolean, can_answer = false) =>
	({
		client: 'cli',
		key: { id: id(9), start: 'wk_abcdef', can_write, can_answer },
	}) as const;

/** The event an operation recorded. */
const event = () =>
	vi.mocked(db_api.record_audit_event).mock.calls[0]?.[2];

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(queue_run).mockResolvedValue(id(1));
	vi.mocked(cancel_run).mockResolvedValue(true);
});

test('every operation has a name of its own and says what it does', () => {
	const names = operations.map(({ name }) => name);

	expect(new Set(names).size).toBe(names.length);
	expect(
		operations.every(({ summary }) => summary.endsWith('.')),
	).toBe(true);
	expect(find_operation('runs.start')).toBe(operate.runs_start);
	expect(find_operation('nothing.here')).toBeUndefined();
});

test('a role without the permission is told the thing is not there', async () => {
	await expect(
		operate.runs_start.call(scope('viewer'), {
			description: 'Work',
			model_id: 'model',
		}),
	).rejects.toMatchObject({ reason: 'not_found' });
	expect(queue_run).not.toHaveBeenCalled();
});

test('input that does not fit is refused, naming the field', async () => {
	await expect(
		operate.runs_cancel.call(scope(), { run_id: 'nope' }),
	).rejects.toMatchObject({
		reason: 'invalid',
		message: expect.stringContaining('run_id'),
	});
});

test('a key that only reads cannot write, whatever its owner’s role', async () => {
	await expect(
		operate.runs_cancel.call(scope('owner', key(false)), {
			run_id: id(1),
		}),
	).rejects.toMatchObject({ reason: 'refused' });
	expect(cancel_run).not.toHaveBeenCalled();
});

test('a key that writes cannot answer unless it may', async () => {
	await expect(
		operate.runs_approve_brief.call(scope('owner', key(true)), {
			run_id: id(1),
			resumes: 0,
		}),
	).rejects.toMatchObject({ reason: 'refused' });
});

test('a key never does more than its owner’s role', async () => {
	await expect(
		operate.runs_cancel.call(scope('viewer', key(true)), {
			run_id: id(1),
		}),
	).rejects.toMatchObject({ reason: 'not_found' });
});

test('what a key does is recorded as its owner’s, with the key and the client', async () => {
	await operate.runs_cancel.call(scope('owner', key(true)), {
		run_id: id(1),
	});
	expect(event()).toMatchObject({
		action: 'run.cancelled',
		source: 'user',
		actor_user_id: 'user-id',
		entities: [
			{ type: 'run', id: id(1) },
			{
				type: 'api_key',
				id: id(9),
				label: 'wk_abcdef',
				role: 'related',
			},
		],
		data: { via: 'cli' },
	});
});

test('the app’s own events carry no key and no client', async () => {
	await operate.runs_cancel.call(scope(), { run_id: id(1) });
	expect(event()).toMatchObject({
		entities: [{ type: 'run', id: id(1) }],
		data: {},
	});
	expect(event()?.data).not.toHaveProperty('via');
});

test('described work starts without shaping unless asked for', async () => {
	await operate.runs_start.call(scope('owner', key(true)), {
		description: 'Work',
		model_id: 'model',
	});
	expect(queue_run).toHaveBeenCalledWith(
		expect.anything(),
		'workspace-a',
		expect.objectContaining({ describe: 'Work', shape: false }),
	);
	expect(event()?.data).toEqual({
		model_id: 'model',
		from: 'description',
		mentioned: 0,
		via: 'cli',
	});
});

test('a role that may not create a factory cannot use a starter', async () => {
	await expect(
		operate.runs_start.call(
			scope('owner', {
				membership: {
					...membership('member'),
					overrides: [{ permission: 'create:agent', allowed: false }],
				},
			}),
			{ description: 'Work', model_id: 'model', starter_id: id(2) },
		),
	).rejects.toMatchObject({ reason: 'refused' });
});

test('stopping a run that has ended is a conflict, and not recorded', async () => {
	vi.mocked(cancel_run).mockResolvedValue(false);
	await expect(
		operate.runs_cancel.call(scope(), { run_id: id(1) }),
	).rejects.toMatchObject({ reason: 'conflict' });
	expect(event()).toBeUndefined();
});

test('a created agent and a saved workflow are recorded', async () => {
	vi.mocked(saved.create_agent).mockResolvedValue(
		// SAFETY: the operation only reads these two.
		{ id: 'agent-id', name: 'Scout' } as Awaited<
			ReturnType<typeof saved.create_agent>
		>,
	);
	vi.mocked(saved.save_workflow).mockResolvedValue(true);
	await operate.agents_create.call(scope(), {
		name: 'Scout',
		instructions: 'Look around.',
	});
	await operate.workflows_save.call(scope(), {
		workflow_id: id(3),
		name: ' Weekly report ',
		description: '',
		steps: [],
	});
	expect(db_api.record_audit_event).toHaveBeenCalledWith(
		expect.anything(),
		'workspace-a',
		expect.objectContaining({
			action: 'agent.saved',
			data: { created: true },
		}),
	);
	expect(db_api.record_audit_event).toHaveBeenCalledWith(
		expect.anything(),
		'workspace-a',
		expect.objectContaining({
			action: 'workflow.saved',
			message: 'Changed workflow Weekly report.',
			data: { created: false, steps: 0 },
		}),
	);
});

test('saving a schedule records when it runs and whether it is on', async () => {
	vi.mocked(schedule_cases.save_schedule).mockResolvedValue(
		// SAFETY: the operation only reads its ID.
		{ id: 'schedule-id' } as Awaited<
			ReturnType<typeof schedule_cases.save_schedule>
		>,
	);
	await operate.schedules_save.call(scope(), {
		target: { workflow_id: id(3) },
		model_id: 'model',
		every: 'day',
		minute: 30,
		hour: 9,
		weekday: 1,
		time_zone: 'Europe/London',
		enabled: false,
	});
	expect(event()).toMatchObject({
		action: 'schedule.saved',
		message: 'Paused the schedule of workflow 00000000.',
		entities: [
			{
				type: 'schedule',
				id: 'schedule-id',
				label: 'schedule',
				role: 'primary',
			},
			{ type: 'workflow', id: id(3), label: '00000000' },
		],
		data: { every: 'day', enabled: false },
	});
});

test('removing a schedule is recorded only when there was one', async () => {
	vi.mocked(get_schedule).mockResolvedValue(
		// SAFETY: the operation only reads its ID.
		{ id: 'schedule-id' } as Awaited<ReturnType<typeof get_schedule>>,
	);
	vi.mocked(delete_schedule).mockResolvedValueOnce(true);
	await operate.schedules_delete.call(scope(), {
		agent_id: 'agent-id',
	});
	expect(event()).toMatchObject({
		action: 'schedule.deleted',
		entities: [
			{ type: 'schedule', id: 'schedule-id', role: 'primary' },
			{ type: 'agent', id: 'agent-id', label: 'agent-id' },
		],
	});

	vi.mocked(db_api.record_audit_event).mockClear();
	vi.mocked(get_schedule).mockResolvedValue(null);
	vi.mocked(delete_schedule).mockResolvedValueOnce(false);
	await operate.schedules_delete.call(scope(), {
		agent_id: 'agent-id',
	});
	expect(event()).toBeUndefined();
});

const message = {
	factory_id: id(4),
	thread_id: id(5),
	recipient_agent_ids: [id(6)],
	content: 'A private message',
	idempotency_key: 'once',
};

test('a message sent to a room is recorded without its words, and a retry is not', async () => {
	vi.mocked(send_factory_message).mockResolvedValueOnce({
		message_id: id(7),
		run_ids: [id(8)],
		created: true,
	});
	await operate.factories_send.call(scope(), message);
	expect(event()).toMatchObject({
		action: 'factory.message_sent',
		entities: [
			{ type: 'thread', id: id(5), role: 'primary' },
			{ type: 'factory', id: id(4), role: 'related' },
			{ type: 'run', id: id(8), role: 'related' },
		],
		data: { turns: 1 },
	});
	expect(JSON.stringify(event())).not.toContain('private');

	vi.mocked(db_api.record_audit_event).mockClear();
	vi.mocked(send_factory_message).mockResolvedValueOnce({
		message_id: id(7),
		run_ids: [id(8)],
		created: false,
	});
	await operate.factories_send.call(scope(), message);
	expect(event()).toBeUndefined();
});
