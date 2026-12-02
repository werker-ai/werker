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

const { agent_fitter } = await import('./agent-fit.ts');

const scope = {
	// SAFETY: the database functions are mocked; the fitter only passes it on.
	db: {} as Db,
	master_key: Buffer.alloc(32),
	workspace_id: 't',
	run_id: 'r',
};

const agents = ['Poet', 'Plumber', 'Unsure', 'Broken'].map(
	(name) => ({
		name,
		instructions: `Role of ${name}.`,
	}),
);

const by_name = new Map<string, number | 'fail'>([
	['Poet', 0.9],
	['Plumber', 0.05],
	['Unsure', 0.5],
	['Broken', 'fail'],
]);

beforeEach(() => vi.clearAllMocks());

test('leaves out only the clear noes, and meters the calls', async () => {
	mocks.workspace_classifier.mockResolvedValue({
		call: vi.fn(
			async (request: { state: { agent: { name: string } } }) => {
				const p = by_name.get(request.state.agent.name);

				if (p === 'fail') throw new Error('down');

				return {
					answers: { fits: { probability: p } },
					model: 'typesafe/jev-latest',
					usage: { input_tokens: 50, output_tokens: 2, cost_usd: 0 },
				};
			},
		),
	});

	const shown = await agent_fitter(scope)('Write a haiku.', agents);

	expect(shown.map((agent) => agent.name)).toEqual([
		'Poet',
		'Unsure',
		'Broken',
	]);
	expect(mocks.add_run_usage).toHaveBeenCalledWith({}, 't', 'r', [
		expect.objectContaining({ input_tokens: 150, output_tokens: 6 }),
	]);
});

test('shows every agent without a classifier', async () => {
	mocks.workspace_classifier.mockResolvedValue({
		unavailable: 'classify@1 is not bound for this workspace',
	});

	expect(await agent_fitter(scope)('Anything.', agents)).toBe(agents);
	expect(mocks.add_run_usage).not.toHaveBeenCalled();
});
