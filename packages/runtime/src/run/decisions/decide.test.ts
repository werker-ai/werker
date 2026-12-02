import type { Db } from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	add_run_usage: vi.fn(async () => {}),
	workspace_classifier: vi.fn(),
}));

vi.mock('@werkerai/db', () => ({
	add_run_usage: mocks.add_run_usage,
}));

vi.mock('../../classifier/classifier.ts', async (actual) => ({
	...(await actual<
		typeof import('../../classifier/classifier.ts')
	>()),
	workspace_classifier: mocks.workspace_classifier,
}));

const { step_decider } = await import('./decide.ts');

const scope = {
	// SAFETY: the database functions are mocked; the decider only passes it on.
	db: {} as Db,
	master_key: Buffer.alloc(32),
	workspace_id: 't',
	run_id: 'r',
};

const request = { state: {}, questions: {} };

beforeEach(() => vi.clearAllMocks());

test("answers with yes's probability and adds the call to the run's usage", async () => {
	mocks.workspace_classifier.mockResolvedValue({
		call: vi.fn(async () => ({
			answers: { answer: { probability: 0.82 } },
			model: 'typesafe/jev-latest',
			usage: { input_tokens: 70, output_tokens: 3, cost_usd: 0.0001 },
		})),
	});

	expect(await step_decider(scope)(request)).toEqual({
		probability: 0.82,
		why: null,
	});
	expect(mocks.add_run_usage).toHaveBeenCalledWith({}, 't', 'r', [
		{
			model: 'typesafe/jev-latest',
			input_tokens: 70,
			output_tokens: 3,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost: 0.0001,
		},
	]);
});

test('no classifier, an unusable answer or a timeout give no answer', async () => {
	mocks.workspace_classifier.mockResolvedValueOnce({
		unavailable: 'classify@1 is not bound for this workspace',
	});
	expect(await step_decider(scope)(request)).toEqual({
		probability: null,
		why: 'classify@1 is not bound for this workspace',
	});

	mocks.workspace_classifier.mockResolvedValueOnce({
		call: vi.fn(async () => ({
			answers: { other: true },
			model: 'm',
			usage: null,
		})),
	});
	expect(await step_decider(scope)(request)).toEqual({
		probability: null,
		why: 'no usable answer',
	});

	mocks.workspace_classifier.mockResolvedValueOnce({
		call: vi.fn(() => new Promise(() => {})),
	});
	expect(await step_decider(scope, 5)(request)).toEqual({
		probability: null,
		why: 'no answer in 0.005 s',
	});
});
