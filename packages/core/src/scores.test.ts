import * as db_api from '@werkerai/db';
import type {
	ScoreDefinition,
	ScoreDefinitionInput,
} from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	get_run_scores,
	get_score_summaries,
	queue_score_backfill,
	save_score,
	score_problems,
} from './scores.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	save_score_definition: vi.fn(),
	queue_score_backfill: vi.fn(),
	read_score_overview: vi.fn(),
	list_run_scores: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;

const id = '00000000-0000-4000-8000-000000000001';
const agent = '00000000-0000-4000-8000-000000000002';

const input: ScoreDefinitionInput = {
	name: ' Counted ',
	question: ' Did it count? ',
	scope_kind: 'all',
	scope_id: null,
	sample_percent: 50,
	enabled: true,
	include_trace: false,
};

beforeEach(() => {
	vi.mocked(db_api.save_score_definition).mockReset();
	vi.mocked(db_api.queue_score_backfill).mockReset();
});

test('a definition needs a name, a question, a scope and a whole sample', () => {
	expect(score_problems(input)).toEqual([]);
	expect(
		score_problems({
			...input,
			name: ' ',
			question: '',
			scope_kind: 'agent',
			sample_percent: 12.5,
		}),
	).toHaveLength(4);
	expect(
		score_problems({ ...input, sample_percent: 101 }),
	).toHaveLength(1);
	expect(
		score_problems({ ...input, question: 'x'.repeat(501) }),
	).toHaveLength(1);
	expect(
		score_problems({
			...input,
			scope_kind: 'agent',
			scope_id: agent,
		}),
	).toEqual([]);
});

test('saving trims the text and drops a scope ID for every run', async () => {
	vi.mocked(db_api.save_score_definition).mockResolvedValue({ id });

	expect(
		await save_score(db, 't', null, { ...input, scope_id: agent }),
	).toBe(id);
	expect(db_api.save_score_definition).toHaveBeenCalledWith(
		db,
		't',
		null,
		{
			...input,
			name: 'Counted',
			question: 'Did it count?',
			scope_id: null,
		},
	);
});

test('a definition with problems is not saved', async () => {
	await expect(
		save_score(db, 't', null, { ...input, name: '' }),
	).rejects.toThrow(TypeError);
	expect(db_api.save_score_definition).not.toHaveBeenCalled();
});

test('a scope outside the workspace is the caller’s mistake; an unknown definition is not found', async () => {
	vi.mocked(db_api.save_score_definition).mockResolvedValue({
		problem: 'scope',
	});
	await expect(
		save_score(db, 't', null, {
			...input,
			scope_kind: 'agent',
			scope_id: agent,
		}),
	).rejects.toThrow(/not in this workspace/);

	vi.mocked(db_api.save_score_definition).mockResolvedValue({
		problem: 'missing',
	});
	expect(await save_score(db, 't', id, input)).toBeNull();
	expect(await save_score(db, 't', 'not-an-id', input)).toBeNull();
});

test('scoring past runs takes 1 to 200 runs of a known definition', async () => {
	vi.mocked(db_api.queue_score_backfill).mockResolvedValue(7);

	expect(await queue_score_backfill(db, 't', id, 20)).toBe(7);
	expect(await queue_score_backfill(db, 't', 'nope', 20)).toBeNull();

	for (const count of [0, 201, 2.5])
		await expect(
			queue_score_backfill(db, 't', id, count),
		).rejects.toThrow(TypeError);

	expect(db_api.queue_score_backfill).toHaveBeenCalledOnce();
});

test('a run’s scores are read only for a run ID', async () => {
	vi.mocked(db_api.list_run_scores).mockResolvedValue([]);

	expect(await get_run_scores(db, 't', 'nope')).toEqual([]);
	expect(db_api.list_run_scores).not.toHaveBeenCalled();
});

test('each definition gets its counts and its own failing runs', async () => {
	const definition = (change: Partial<ScoreDefinition>) => ({
		...input,
		id,
		scope_name: null,
		builtin: null,
		updated_at: '2026-11-24T10:00:00Z',
		...change,
	});

	const failure = {
		definition_id: id,
		run_id: 'r1',
		instructions: 'Count',
		workflow_name: null,
		agent_name: null,
		reason: 'No.',
		scored_at: '2026-11-24T10:00:00Z',
	};

	vi.mocked(db_api.read_score_overview).mockResolvedValue({
		definitions: [definition({}), definition({ id: agent })],
		counts: [
			{
				definition_id: id,
				passed: 3,
				failed: 1,
				not_scored: 2,
				queued: 0,
				cost_usd: 0.01,
			},
		],
		failures: [failure],
	});

	const summaries = await get_score_summaries(db, 't', '7d');

	expect(summaries[0]).toMatchObject({
		passed: 3,
		failed: 1,
		not_scored: 2,
		cost_usd: 0.01,
		failures: [failure],
	});
	expect(summaries[1]).toMatchObject({
		passed: 0,
		failed: 0,
		queued: 0,
		failures: [],
	});
});
