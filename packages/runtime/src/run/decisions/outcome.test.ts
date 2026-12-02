import type { Db } from '@werkerai/db';
import type { JsonValue } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	read_outcome_source: vi.fn(),
	read_turn_request: vi.fn(async () => null),
	save_run_outcome: vi.fn(async () => {}),
	add_run_usage: vi.fn(async () => {}),
	workspace_classifier: vi.fn(),
}));

vi.mock('@werkerai/db', () => ({
	read_outcome_source: mocks.read_outcome_source,
	read_turn_request: mocks.read_turn_request,
	save_run_outcome: mocks.save_run_outcome,
	add_run_usage: mocks.add_run_usage,
}));

vi.mock('../../classifier/classifier.ts', async (actual) => ({
	...(await actual<
		typeof import('../../classifier/classifier.ts')
	>()),
	workspace_classifier: mocks.workspace_classifier,
}));

const { label_outcome } = await import('./outcome.ts');

// SAFETY: the database functions are mocked; labelling only passes it on.
const db = {} as Db;
const key = Buffer.alloc(32);

const source = {
	status: 'done',
	quiet: false,
	asked: false,
	instructions: 'Count the files.',
	result: 'There are 3 files.',
	error: null,
};

const answering = (answers: JsonValue) => ({
	call: vi.fn(async () => ({ answers, model: 'm', usage: null })),
});

beforeEach(() => vi.clearAllMocks());

test('code labels a failed run without asking the classifier', async () => {
	mocks.read_outcome_source.mockResolvedValue({
		...source,
		status: 'failed',
	});

	expect(await label_outcome(db, key, 't', 'r')).toBe('failed');
	expect(mocks.workspace_classifier).not.toHaveBeenCalled();
	expect(mocks.save_run_outcome).toHaveBeenCalledWith(
		db,
		't',
		'r',
		'failed',
	);
});

test('the classifier labels a done run code cannot settle', async () => {
	mocks.read_outcome_source.mockResolvedValue(source);
	mocks.workspace_classifier.mockResolvedValue(
		answering({
			answered: { probability: 0.92 },
			blocked: { probability: 0.03 },
		}),
	);

	expect(await label_outcome(db, key, 't', 'r')).toBe('answered');
});

test("the classifier's spend is added to the run's usage", async () => {
	mocks.read_outcome_source.mockResolvedValue(source);
	mocks.workspace_classifier.mockResolvedValue({
		call: vi.fn(async () => ({
			answers: {
				answered: { probability: 0.92 },
				blocked: { probability: 0.03 },
			},
			model: 'typesafe/jev',
			usage: { input_tokens: 120, output_tokens: 6, cost_usd: 0.001 },
		})),
	});

	await label_outcome(db, key, 't', 'r');
	expect(mocks.add_run_usage).toHaveBeenCalledWith(db, 't', 'r', [
		{
			model: 'typesafe/jev',
			input_tokens: 120,
			output_tokens: 6,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost: 0.001,
		},
	]);
});

test('no classifier, an unsettled answer or a failure leaves it unlabelled', async () => {
	mocks.read_outcome_source.mockResolvedValue(source);

	mocks.workspace_classifier.mockResolvedValueOnce({
		unavailable: 'no',
	});
	expect(await label_outcome(db, key, 't', 'r')).toBeNull();

	mocks.workspace_classifier.mockResolvedValueOnce(
		answering({
			answered: { probability: 0.5 },
			blocked: { probability: 0.1 },
		}),
	);
	expect(await label_outcome(db, key, 't', 'r')).toBeNull();

	mocks.workspace_classifier.mockRejectedValueOnce(new Error('down'));
	expect(await label_outcome(db, key, 't', 'r')).toBeNull();
	expect(mocks.save_run_outcome).not.toHaveBeenCalled();
});
