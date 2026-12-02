import type { Db } from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	list_saved_items: vi.fn(),
	add_run_usage: vi.fn(async () => {}),
	workspace_classifier: vi.fn(),
}));

vi.mock('@werkerai/db', () => ({
	list_saved_items: mocks.list_saved_items,
	add_run_usage: mocks.add_run_usage,
}));

vi.mock('../../classifier/classifier.ts', async (actual) => ({
	...(await actual<
		typeof import('../../classifier/classifier.ts')
	>()),
	workspace_classifier: mocks.workspace_classifier,
}));

const { saved_offerer } = await import('./saved-offers.ts');

const scope = {
	// SAFETY: the database functions are mocked; the scorer only passes it on.
	db: {} as Db,
	master_key: Buffer.alloc(32),
	workspace_id: 't',
	run_id: 'r',
};

const item = (name: string) => ({
	kind: 'workflow' as const,
	id: `id-${name}`,
	name,
	does: `Does ${name}.`,
});

// Answers by the saved item's name in the request.
const answering = (by_name: Record<string, number | 'fail'>) => ({
	call: vi.fn(
		async (request: { state: { saved: { name: string } } }) => {
			const p = by_name[request.state.saved.name];

			if (p === 'fail') throw new Error('down');

			return {
				answers: { fits: { probability: p } },
				model: 'typesafe/jev-latest',
				usage: { input_tokens: 100, output_tokens: 5, cost_usd: 0 },
			};
		},
	),
});

beforeEach(() => vi.clearAllMocks());

test('offers the clear fits, best first, and meters every call', async () => {
	mocks.list_saved_items.mockResolvedValue(
		['Haiku', 'Report', 'Lister'].map(item),
	);
	mocks.workspace_classifier.mockResolvedValue(
		answering({ Haiku: 0.93, Report: 0.5, Lister: 'fail' }),
	);

	const offers = await saved_offerer(scope)('Write a haiku.');

	expect(offers.map((offer) => offer.name)).toEqual(['Haiku']);
	expect(mocks.add_run_usage).toHaveBeenCalledWith({}, 't', 'r', [
		expect.objectContaining({
			model: 'typesafe/jev-latest',
			input_tokens: 200,
			output_tokens: 10,
		}),
	]);
});

test('offers nothing without saved work or a classifier', async () => {
	mocks.list_saved_items.mockResolvedValueOnce([]);
	expect(await saved_offerer(scope)('Anything.')).toEqual([]);
	expect(mocks.workspace_classifier).not.toHaveBeenCalled();

	mocks.list_saved_items.mockResolvedValueOnce([item('Haiku')]);
	mocks.workspace_classifier.mockResolvedValueOnce({
		unavailable: 'classify@1 is not bound for this workspace',
	});
	expect(await saved_offerer(scope)('Anything.')).toEqual([]);
	expect(mocks.add_run_usage).not.toHaveBeenCalled();
});
