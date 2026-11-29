import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import type {
	BoundCapability,
	MeteredHandler,
} from '@werkerai/connections';
import { classify_rows_limits } from '@werkerai/rules';
import { expect, test, vi } from 'vitest';
import { classify_rows_tool } from './classify-rows.ts';

// SAFETY: classify_rows does not read the harness API.
const api = {} as ToolExecutionApi;

/** A classifier whose answer is the row's `score` field. */
const scoring = () =>
	vi.fn<MeteredHandler>(async (args) => {
		const score =
			JSON.stringify(args).match(/"score":([0-9.]+)/)?.[1];

		return {
			value: { answers: { matches: { probability: Number(score) } } },
			usage: { input_tokens: 10, output_tokens: 1, cost_usd: 0 },
		};
	});

const bound = (metered: MeteredHandler): BoundCapability => ({
	name: 'classify',
	version: '1',
	description: 'fixture',
	run: async () => null,
	metered,
	model: 'typesafe/jev-latest',
});

const question = {
	instructions: 'Is `row.text` urgent?',
	true: 'It asks for help now.',
	false: 'It can wait.',
};

type Args = {
	rows: Record<string, string | number>[];
	fields?: string[];
	limit?: number;
};

const run = (
	tool: ReturnType<typeof classify_rows_tool>,
	args: Args,
) =>
	tool.execute(
		{ question, limit: 2, ...args },
		api,
		BACKGROUND_CONTEXT,
	);

test('the top rows come back as indexes with probabilities, and the spend as usage', async () => {
	const metered = scoring();
	const tool = classify_rows_tool(bound(metered));

	const result = await run(tool, {
		rows: [{ score: 0.1 }, { score: 0.9 }, { score: 0.5 }],
	});

	expect(result.structuredOutput).toEqual({
		rows: [
			{ index: 1, probability: 0.9 },
			{ index: 2, probability: 0.5 },
		],
		scored: 3,
		cached: 0,
		failed: 0,
		stopped: null,
	});
	expect(result.usage).toMatchObject({ input: 30, output: 3 });
	expect(metered).toHaveBeenCalledTimes(3);
});

test('a run asks the same question about the same row once', async () => {
	const metered = scoring();
	const tool = classify_rows_tool(bound(metered));

	await run(tool, { rows: [{ score: 0.4 }] });

	const again = await run(tool, {
		rows: [{ score: 0.4 }, { score: 0.2 }],
	});

	expect(metered).toHaveBeenCalledTimes(2);
	expect(again.structuredOutput).toMatchObject({
		scored: 2,
		cached: 1,
	});
});

test('only the named fields are sent, and a failing row is counted, not scored', async () => {
	const metered = vi.fn<MeteredHandler>(async (args) => {
		if (JSON.stringify(args).includes('boom'))
			throw new Error('down');

		return {
			value: { answers: { matches: { probability: 0.8 } } },
			usage: null,
		};
	});

	const tool = classify_rows_tool(bound(metered));

	const result = await run(tool, {
		rows: [{ text: 'help', secret: 'not sent' }, { text: 'boom' }],
		fields: ['text'],
	});

	expect(JSON.stringify(metered.mock.calls)).not.toContain(
		'not sent',
	);
	expect(result.structuredOutput).toMatchObject({
		scored: 1,
		failed: 1,
	});
});

test('more rows than the limit are cut and say so', async () => {
	const tool = classify_rows_tool(bound(scoring()));

	const rows = Array.from(
		{ length: classify_rows_limits.rows + 1 },
		(_, index) => ({ score: index / 10_000 }),
	);

	const result = await run(tool, { rows, limit: 1 });

	expect(result.structuredOutput).toMatchObject({
		scored: classify_rows_limits.rows,
		stopped: 'row_limit',
	});
});
