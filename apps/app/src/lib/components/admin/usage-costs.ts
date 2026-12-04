/**
 * Cost per day split by model for the usage chart: the models that cost
 * most each get a series, the rest are added up as one.
 */

import type { UsageOverview } from '@werkerai/domain';

export type CostParts = {
	/** One per series: a model, then `other` when the rest cost anything. */
	readonly labels: readonly string[];
	/** By `YYYY-MM-DD`: each series' cost that day, in `labels` order. */
	readonly by_day: ReadonlyMap<string, readonly number[]>;
};

/** A model's name without its provider's path: `gpt-5` of `openai/gpt-5`. */
export const model_name = (model: string) =>
	model.slice(model.lastIndexOf('/') + 1);

export function cost_parts(
	usage: Pick<UsageOverview, 'day_costs' | 'models'>,
	other: string,
	top = 4,
): CostParts {
	// `models` is most spent first.
	const chosen = usage.models
		.filter((model) => model.cost > 0)
		.slice(0, top)
		.map((model) => model.model);

	const by_day = new Map<string, number[]>();
	let rest = 0;

	for (const { date, model, cost } of usage.day_costs) {
		const parts =
			by_day.get(date) ?? Array(chosen.length + 1).fill(0);

		const index = chosen.indexOf(model);

		parts[index === -1 ? chosen.length : index] += cost;

		if (index === -1) rest += cost;
		by_day.set(date, parts);
	}

	return {
		labels: [...chosen.map(model_name), ...(rest > 0 ? [other] : [])],
		by_day,
	};
}
