import type * as v from 'valibot';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	permission: vi.fn(),
	audit: vi.fn(),
	save_score: vi.fn(),
	queue_score_backfill: vi.fn(),
}));

// Commands become their handlers, marked as SvelteKit expects; queries
// hand back something to refresh.
vi.mock('$app/server', () => {
	const remote = <T extends object>(value: T, type: string) =>
		Object.assign(value, { __: { type } });

	return {
		getRequestEvent: () => ({}),
		query: () => remote(() => ({ refresh: vi.fn() }), 'query'),
		command: <I, O>(
			_schema: v.GenericSchema<I>,
			handler: (input: I) => Promise<O>,
		) => remote(handler, 'command'),
	};
});

vi.mock('#lib/server/auth/access.js', () => ({
	require_permission: mocks.permission,
}));

vi.mock('#lib/server/db.js', () => ({ db: {} }));

vi.mock('#lib/server/audit.js', () => ({
	audit: mocks.audit,
}));

vi.mock('@werkerai/core', () => ({
	get_run_scores: vi.fn(),
	get_score_summaries: vi.fn(),
	list_agents: vi.fn(),
	list_factories: vi.fn(),
	list_workflows: vi.fn(),
	queue_score_backfill: mocks.queue_score_backfill,
	save_score: mocks.save_score,
	short: (id: string) => id.slice(0, 8),
}));

import { save_score, score_past_runs } from './scores.remote.js';

const definition_id = '00000000-0000-4000-8000-000000000009';

const input = {
	id: null,
	name: ' Counted ',
	question: 'Did it count?',
	scope_kind: 'all' as const,
	scope_id: null,
	sample_percent: 50,
	enabled: false,
	include_trace: false,
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.permission.mockReturnValue({ workspace_id: 'workspace-a' });
});

test('saving a score needs the settings permission and is recorded', async () => {
	mocks.save_score.mockResolvedValue(definition_id);

	expect(await save_score(input)).toBe(definition_id);
	expect(mocks.permission.mock.calls[0]?.[1]).toBe(
		'configure:settings',
	);
	expect(mocks.audit).toHaveBeenCalledWith('workspace-a', {
		action: 'score.saved',
		message: 'Added score Counted (switched off).',
		entities: [
			{
				type: 'score',
				id: definition_id,
				label: 'Counted',
				role: 'primary',
			},
		],
		data: {
			scope: 'all',
			sample_percent: 50,
			enabled: false,
			include_trace: false,
		},
	});
});

test('a score that was not saved is not recorded', async () => {
	mocks.save_score.mockResolvedValue(null);

	await expect(
		save_score({ ...input, id: definition_id }),
	).rejects.toMatchObject({ status: 404 });
	expect(mocks.audit).not.toHaveBeenCalled();

	mocks.save_score.mockRejectedValue(
		new TypeError('Give it a name.'),
	);
	await expect(save_score(input)).rejects.toMatchObject({
		status: 400,
	});
	expect(mocks.audit).not.toHaveBeenCalled();
});

test('scoring past runs is recorded with how many were queued', async () => {
	mocks.queue_score_backfill.mockResolvedValue(12);

	expect(await score_past_runs({ definition_id, count: 20 })).toBe(
		12,
	);
	expect(mocks.permission.mock.calls[0]?.[1]).toBe(
		'configure:settings',
	);
	expect(mocks.audit).toHaveBeenCalledWith(
		'workspace-a',
		expect.objectContaining({
			action: 'score.backfill_queued',
			data: { asked: 20, queued: 12 },
		}),
	);
});

test('scoring past runs of an unknown score is a 404 and not recorded', async () => {
	mocks.queue_score_backfill.mockResolvedValue(null);

	await expect(
		score_past_runs({ definition_id, count: 20 }),
	).rejects.toMatchObject({ status: 404 });
	expect(mocks.audit).not.toHaveBeenCalled();
});
