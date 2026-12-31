import { copyJson } from '@earendil-works/chord/json';
import {
	arr,
	map,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	str,
	unknown,
} from '@earendil-works/pi-schema';
import {
	json_object,
	type BoundCapability,
	type ClassifyUsage,
} from '@werkerai/connections';
import type { JsonValue } from '@werkerai/domain';
import {
	classify_rows_limits as limits,
	ranked_rows,
	row_key,
	row_request,
	row_state,
	type RowQuestion,
} from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from './define.ts';
import { tool_usage } from './usage.ts';

/** classify@1's answer to a row's one question. */
const row_answer = v.object({
	answers: v.object({
		matches: v.object({ probability: v.number() }),
	}),
});

/** What one run's row scoring has asked, and spent, so far. */
type RunRows = {
	answered: Map<string, number>;
	input_tokens: number;
};

/**
 * Asks `question` of every row, `at_once` at a time, reusing answers
 * the run already has and stopping at the run's token budget. A row
 * whose call fails or answers nothing usable is counted, not scored.
 */
async function score_rows(
	classify: BoundCapability,
	run: RunRows,
	ask: {
		rows: readonly Record<string, JsonValue>[];
		question: RowQuestion;
		fields: readonly string[] | undefined;
	},
) {
	const scored: { index: number; probability: number }[] = [];

	const spent: ClassifyUsage = {
		input_tokens: 0,
		output_tokens: 0,
		cost_usd: 0,
	};

	const counts = { cached: 0, failed: 0, budget: false };
	let next = 0;

	const score = async (index: number) => {
		const state = row_state(ask.rows[index] ?? {}, ask.fields);
		const key = row_key(state, ask.question);
		const known = run.answered.get(key);

		if (known !== undefined) {
			counts.cached++;
			scored.push({ index, probability: known });

			return;
		}

		const { value, usage } = await classify.metered(
			copyJson(row_request(state, ask.question)),
		);

		if (usage) {
			run.input_tokens += usage.input_tokens;
			spent.input_tokens += usage.input_tokens;
			spent.output_tokens += usage.output_tokens;
			spent.cost_usd += usage.cost_usd;
		}

		const answer = v.safeParse(row_answer, value);

		if (!answer.success) {
			counts.failed++;

			return;
		}

		const probability = answer.output.answers.matches.probability;

		run.answered.set(key, probability);
		scored.push({ index, probability });
	};

	const worker = async () => {
		while (next < ask.rows.length) {
			if (run.input_tokens >= limits.run_input_tokens) {
				counts.budget = true;

				return;
			}

			await score(next++).catch(() => {
				counts.failed++;
			});
		}
	};

	await Promise.all(Array.from({ length: limits.at_once }, worker));

	return { scored, spent, ...counts };
}

/**
 * tools.classify_rows: one yes/no question asked of every row through
 * the run's classify@1 binding; the top rows back as indexes with their
 * probabilities, so the rows never pass through the model. A run asks
 * the same question about the same row once, and stops at the row
 * limit or the run's token budget. The calls' spend is the tool
 * result's usage, put on the bound model by `usage_rows`.
 */
export function classify_rows_tool(classify: BoundCapability) {
	// This extension is made for one run.
	const run: RunRows = { answered: new Map(), input_tokens: 0 };

	return define_tool({
		name: 'classify_rows',
		description:
			'classify_rows: ask one yes/no question of every row and get the best matches back. Args { rows: [{...}], question: { instructions, true, false }, fields?: [names sent of each row, default all], order?: "desc" | "asc", limit }. Write instructions about `row` (e.g. "Is `row.text` a complaint about delivery?") and describe yes and no as concrete situations. Resolves to { rows: [{ index, probability }], scored, cached, failed, stopped } where index is the row\'s position in what you passed: join it back in your script. Ask for the ranking you need with order and limit and use the order it returns; do not re-rank by hand. A probability between 0.3 and 0.7 is unsettled; decide in your script.',
		parameters: obj({
			rows: arr(map(unknown())),
			question: obj({
				instructions: str(),
				true: str(),
				false: str(),
			}),
			fields: opt(arr(str())),
			order: opt(oneOf(['desc', 'asc'])),
			limit: num(),
		}),
		structuredOutputSchema: obj({
			rows: arr(obj({ index: num(), probability: num() })),
			scored: num(),
			cached: num(),
			failed: num(),
			stopped: nullable(oneOf(['row_limit', 'token_budget'])),
		}),
		callers: ['tools'],
		// Classifying has no side effects; repeating it is safe.
		replay: 'safe',
		execute: async (args) => {
			// Parsed to plain JSON at the boundary: what a script passed.
			const rows = v.parse(
				v.array(json_object),
				copyJson(args.rows.slice(0, limits.rows)),
			);

			const done = await score_rows(classify, run, {
				rows,
				question: args.question,
				fields: args.fields,
			});

			let stopped: 'row_limit' | 'token_budget' | null = null;

			if (done.budget) stopped = 'token_budget';
			else if (args.rows.length > limits.rows) stopped = 'row_limit';

			const result = {
				rows: ranked_rows(
					done.scored,
					args.order ?? 'desc',
					args.limit,
				),
				scored: done.scored.length,
				cached: done.cached,
				failed: done.failed,
				stopped,
			};

			return {
				output: [
					{ type: 'text' as const, text: JSON.stringify(result) },
				],
				structuredOutput: result,
				usage: tool_usage(done.spent),
			};
		},
	});
}
