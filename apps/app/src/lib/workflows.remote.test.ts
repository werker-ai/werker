import type * as v from 'valibot';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	permission: vi.fn(),
	audit: vi.fn(),
	create_agent: vi.fn(),
	save_workflow: vi.fn(),
	get_schedule: vi.fn(),
	save_schedule: vi.fn(),
	delete_schedule: vi.fn(),
}));

// Commands become their handlers, marked as SvelteKit expects; queries
// hand back something to refresh or set. Forms are not called here.
vi.mock('$app/server', () => {
	const remote = <T extends object>(value: T, type: string) =>
		Object.assign(value, { __: { type } });

	return {
		getRequestEvent: () => ({}),
		query: () =>
			remote(() => ({ refresh: vi.fn(), set: vi.fn() }), 'query'),
		command: <I, O>(
			_schema: v.GenericSchema<I>,
			handler: (input: I) => Promise<O>,
		) => remote(handler, 'command'),
		form: () => remote({}, 'form'),
	};
});

vi.mock('#lib/server/access.js', () => ({
	require_permission: mocks.permission,
}));

vi.mock('#lib/server/db.js', () => ({ db: {} }));

vi.mock('#lib/server/audit.js', () => ({
	audit: mocks.audit,
	audit_run: vi.fn(),
	short: (id: string) => id.slice(0, 8),
}));

// Who a version of the saved agent or workflow is recorded against.
vi.mock('#lib/server/author.js', () => ({
	author: () => ({ source: 'user', actor_label: 'ada@example.com' }),
}));

vi.mock('@werkerai/core', () => ({
	update_agent: vi.fn(),
	create_agent: mocks.create_agent,
	save_workflow: mocks.save_workflow,
	get_schedule: mocks.get_schedule,
	save_schedule: mocks.save_schedule,
	delete_schedule: mocks.delete_schedule,
	create_workflow: vi.fn(),
	discard_equipment: vi.fn(),
	get_agent: vi.fn(),
	get_workflow: vi.fn(),
	list_agents: vi.fn(),
	list_workflows: vi.fn(),
	queue_run: vi.fn(),
}));

import {
	create_agent,
	delete_schedule,
	save_schedule,
	save_workflow,
} from './workflows.remote.js';

const workflow_id = '00000000-0000-4000-8000-000000000003';

beforeEach(() => {
	vi.clearAllMocks();
	mocks.permission.mockReturnValue({ workspace_id: 'workspace-a' });
});

test('a created agent and a saved workflow are recorded', async () => {
	mocks.create_agent.mockResolvedValue({
		id: 'agent-id',
		name: 'Scout',
	});
	mocks.save_workflow.mockResolvedValue(true);
	await create_agent({ name: 'Scout', instructions: 'Look around.' });
	await save_workflow({
		workflow_id,
		name: ' Weekly report ',
		description: '',
		steps: [],
	});
	expect(mocks.audit).toHaveBeenCalledWith(
		'workspace-a',
		expect.objectContaining({
			action: 'agent.saved',
			data: { created: true },
		}),
	);
	expect(mocks.audit).toHaveBeenCalledWith(
		'workspace-a',
		expect.objectContaining({
			action: 'workflow.saved',
			message: 'Changed workflow Weekly report.',
			data: { created: false, steps: 0 },
		}),
	);
});

test('saving a schedule records when it runs and whether it is on', async () => {
	mocks.save_schedule.mockResolvedValue({ id: 'schedule-id' });
	await save_schedule({
		target: { workflow_id },
		model_id: 'model',
		every: 'day',
		minute: 30,
		hour: 9,
		weekday: 1,
		time_zone: 'Europe/London',
		enabled: false,
	});
	expect(mocks.audit).toHaveBeenCalledWith(
		'workspace-a',
		expect.objectContaining({
			action: 'schedule.saved',
			message: 'Paused the schedule of workflow 00000000.',
			entities: [
				{
					type: 'schedule',
					id: 'schedule-id',
					label: 'schedule',
					role: 'primary',
				},
				{ type: 'workflow', id: workflow_id, label: '00000000' },
			],
			data: expect.objectContaining({ every: 'day', enabled: false }),
		}),
	);
});

test('removing a schedule is recorded only when there was one', async () => {
	mocks.get_schedule.mockResolvedValue({ id: 'schedule-id' });
	mocks.delete_schedule.mockResolvedValueOnce(true);
	await delete_schedule({ agent_id: 'agent-id' });
	expect(mocks.audit).toHaveBeenCalledWith(
		'workspace-a',
		expect.objectContaining({
			action: 'schedule.deleted',
			entities: [
				{
					type: 'schedule',
					id: 'schedule-id',
					label: 'schedule',
					role: 'primary',
				},
				{ type: 'agent', id: 'agent-id', label: 'agent-id' },
			],
		}),
	);

	mocks.audit.mockClear();
	mocks.get_schedule.mockResolvedValue(null);
	mocks.delete_schedule.mockResolvedValueOnce(false);
	await delete_schedule({ agent_id: 'agent-id' });
	expect(mocks.audit).not.toHaveBeenCalled();
});
