import { copyJson } from '@earendil-works/chord/json';
import type { ClassifyUsage } from '@werkerai/connections';
import type { JsonValue } from '@werkerai/domain';
import { classify_rows_limits } from '@werkerai/rules';
import * as v from 'valibot';
import type { workspace_classifier } from './classifier.ts';
import { redact_value } from '../redact.ts';
import { within } from './within.ts';

type Call = Extract<
	Awaited<ReturnType<typeof workspace_classifier>>,
	{ call: unknown }
>['call'];

/** What a batch of classify@1 calls cost, for the run's usage. */
export type Spent = { model: string; usage: ClassifyUsage };

export const no_spend = (): Spent => ({
	model: '',
	usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
});

const answers = v.record(
	v.string(),
	v.object({ probability: v.number() }),
);

/**
 * Asks classify@1 each request, `classify_rows_limits.at_once` at a
 * time, within `timeout_ms`, and gives the probability of `question`'s
 * yes for each, in order. A request whose call fails or answers
 * nothing usable, or is not asked in time, has none. `spent` grows as
 * calls return, so a caller can save it even when the time runs out.
 */
export async function ask_each(
	call: Call,
	requests: readonly JsonValue[],
	question: string,
	{
		spent,
		timeout_ms,
		text_limit,
	}: {
		spent: Spent;
		timeout_ms: number;
		text_limit: number;
	},
) {
	const probabilities: (number | null)[] = requests.map(() => null);
	let next = 0;

	const worker = async () => {
		while (next < requests.length) {
			const index = next++;

			const result = await call(
				copyJson(redact_value(requests[index]!, text_limit)),
			).catch(() => null);

			if (!result) continue;

			spent.model = result.model;
			spent.usage.input_tokens += result.usage?.input_tokens ?? 0;
			spent.usage.output_tokens += result.usage?.output_tokens ?? 0;
			spent.usage.cost_usd += result.usage?.cost_usd ?? 0;

			const parsed = v.safeParse(answers, result.answers);

			probabilities[index] = parsed.success
				? (parsed.output[question]?.probability ?? null)
				: null;
		}
	};

	await within(
		Promise.all(
			Array.from({ length: classify_rows_limits.at_once }, worker),
		),
		timeout_ms,
	).catch(() => {});

	return probabilities;
}
