import type { Db } from '@werkerai/db';
import type { JsonValue } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	read_outcome_source: vi.fn(),
	read_turn_request: vi.fn(async () => null),
	save_run_outcome: vi.fn(async () => {}),
	tenant_classifier: vi.fn(),
}));

vi.mock('@werkerai/db', () => ({
	read_outcome_source: mocks.read_outcome_source,
	read_turn_request: mocks.read_turn_request,
	save_run_outcome: mocks.save_run_outcome,
}));

vi.mock('../classifier.ts', () => ({
	tenant_classifier: mocks.tenant_classifier,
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
	expect(mocks.tenant_classifier).not.toHaveBeenCalled();
	expect(mocks.save_run_outcome).toHaveBeenCalledWith(
		db,
		't',
		'r',
		'failed',
	);
});

test('the classifier labels a done run code cannot settle', async () => {
	mocks.read_outcome_source.mockResolvedValue(source);
	mocks.tenant_classifier.mockResolvedValue(
		answering({
			answered: { probability: 0.92 },
			blocked: { probability: 0.03 },
		}),
	);

	expect(await label_outcome(db, key, 't', 'r')).toBe('answered');
});

test('no classifier, an unsettled answer or a failure leaves it unlabelled', async () => {
	mocks.read_outcome_source.mockResolvedValue(source);

	mocks.tenant_classifier.mockResolvedValueOnce({
		unavailable: 'no',
	});
	expect(await label_outcome(db, key, 't', 'r')).toBeNull();

	mocks.tenant_classifier.mockResolvedValueOnce(
		answering({
			answered: { probability: 0.5 },
			blocked: { probability: 0.1 },
		}),
	);
	expect(await label_outcome(db, key, 't', 'r')).toBeNull();

	mocks.tenant_classifier.mockRejectedValueOnce(new Error('down'));
	expect(await label_outcome(db, key, 't', 'r')).toBeNull();
	expect(mocks.save_run_outcome).not.toHaveBeenCalled();
});
