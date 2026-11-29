import type { UsageState } from '@earendil-works/pi-durable';
import type { ClassifyUsage } from '@werkerai/connections';
import type { RunUsage } from '@werkerai/domain';

type Spent = UsageState['models'][string];

/**
 * A run's spend per model, from its durable session total. A tool's
 * spend is keyed by tool name only, so it is put on the model in
 * `tool_models` (a bound capability's, such as classify@1's); a tool
 * not listed there is left out.
 */
export function usage_rows(
	state: UsageState,
	tool_models: Readonly<Record<string, string | null>> = {},
): RunUsage[] {
	const rows = new Map<string, RunUsage>();

	const add = (model: string, usage: Spent) => {
		const seen = rows.get(model);

		rows.set(model, {
			model,
			input_tokens: (seen?.input_tokens ?? 0) + usage.input,
			output_tokens: (seen?.output_tokens ?? 0) + usage.output,
			cache_read_tokens:
				(seen?.cache_read_tokens ?? 0) + usage.cacheRead,
			cache_write_tokens:
				(seen?.cache_write_tokens ?? 0) + usage.cacheWrite,
			cost: (seen?.cost ?? 0) + usage.cost.total,
		});
	};

	for (const [model, usage] of Object.entries(state.models))
		add(model, usage);

	for (const [tool, usage] of Object.entries(state.tools)) {
		const model = tool_models[tool];

		if (model) add(model, usage);
	}

	return [...rows.values()];
}

/**
 * A call's spend in Pi's usage shape. Only totals are reported, so the
 * whole cost is on `total`.
 */
export function tool_usage(usage: ClassifyUsage) {
	return {
		input: usage.input_tokens,
		output: usage.output_tokens,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: usage.input_tokens + usage.output_tokens,
		cost: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			total: usage.cost_usd,
		},
	};
}
