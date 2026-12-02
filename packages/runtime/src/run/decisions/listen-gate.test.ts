import type { Db } from '@werkerai/db';
import type { JsonValue } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	read_listening_turn: vi.fn(),
	add_run_usage: vi.fn(async () => {}),
	workspace_classifier: vi.fn(),
}));

vi.mock('@werkerai/db', () => ({
	read_listening_turn: mocks.read_listening_turn,
	add_run_usage: mocks.add_run_usage,
}));

vi.mock('../../classifier/classifier.ts', async (actual) => ({
	...(await actual<
		typeof import('../../classifier/classifier.ts')
	>()),
	workspace_classifier: mocks.workspace_classifier,
}));

const { listen_gate } = await import('./listen-gate.ts');

const scope = {
	// SAFETY: the database functions are mocked; the check only passes it on.
	db: {} as Db,
	master_key: Buffer.alloc(32),
	workspace_id: 't',
	run_id: 'r',
};

const turn = {
	message: { from: 'User', content: 'Is the API done?' },
	member: { name: 'QA', role: 'member', responsibilities: 'Testing' },
	addressed: [
		{ name: 'Backend', role: 'lead', responsibilities: 'API' },
	],
};

const answering = (answers: JsonValue) =>
	vi.fn(async () => ({
		answers,
		model: 'typesafe/jev-latest',
		usage: { input_tokens: 90, output_tokens: 4, cost_usd: 0 },
	}));

beforeEach(() => {
	vi.clearAllMocks();
	mocks.read_listening_turn.mockResolvedValue(turn);
});

test('a clear no skips the turn and its spend is saved on the run', async () => {
	mocks.workspace_classifier.mockResolvedValue({
		call: answering({ about_member: { probability: 0.08 } }),
	});

	expect(await listen_gate(scope)).toEqual({
		skip: true,
		about_member: 0.08,
	});
	expect(mocks.add_run_usage).toHaveBeenCalledWith({}, 't', 'r', [
		expect.objectContaining({
			model: 'typesafe/jev-latest',
			input_tokens: 90,
		}),
	]);
});

test('an unsettled answer runs the turn', async () => {
	mocks.workspace_classifier.mockResolvedValue({
		call: answering({ about_member: { probability: 0.45 } }),
	});

	expect((await listen_gate(scope))?.skip).toBe(false);
});

test('not a listening turn, no classifier, a failure or no usable answer: the turn runs', async () => {
	mocks.read_listening_turn.mockResolvedValueOnce(null);
	expect(await listen_gate(scope)).toBeNull();

	mocks.workspace_classifier.mockResolvedValueOnce({
		unavailable: 'not bound',
	});
	expect(await listen_gate(scope)).toBeNull();

	mocks.workspace_classifier.mockResolvedValueOnce({
		call: vi.fn(async () => {
			throw new Error('provider down');
		}),
	});
	expect(await listen_gate(scope)).toBeNull();

	mocks.workspace_classifier.mockResolvedValueOnce({
		call: answering({ something_else: true }),
	});
	expect(await listen_gate(scope)).toBeNull();

	mocks.workspace_classifier.mockResolvedValueOnce({
		call: vi.fn(() => new Promise(() => {})),
	});
	expect(await listen_gate(scope, 5)).toBeNull();
});
