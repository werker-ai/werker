import type { UsageState } from '@earendil-works/pi-durable';
import type { RunUsage } from '@werkerai/domain';

/**
 * A run's spend per model, from its durable session total. Tool
 * results that report usage have no model identity and are left out;
 * none of Werker's tools report any.
 */
export function usage_rows(state: UsageState): RunUsage[] {
	return Object.entries(state.models).map(([model, usage]) => ({
		model,
		input_tokens: usage.input,
		output_tokens: usage.output,
		cache_read_tokens: usage.cacheRead,
		cache_write_tokens: usage.cacheWrite,
		cost: usage.cost.total,
	}));
}
